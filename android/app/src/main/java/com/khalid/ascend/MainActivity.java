package com.khalid.ascend;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.app.KeyguardManager;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebView;

import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // True while Ascend is on screen (between onResume and onPause). The Wake Up backup alarm reads it.
    private static volatile boolean resumedNow = false;

    public static boolean isResumedNow() {
        return resumedNow;
    }

    private BroadcastReceiver screenOffReceiver;
    private boolean alarmActive = false;      // an alarm opened the app and its alert is still up
    private boolean alarmWasLocked = false;   // the phone was locked when the alarm fired
    private boolean alarmAlertShown = false;  // the page told us its alert screen is up
    private final Handler uiHandler = new Handler(Looper.getMainLooper());
    private final Runnable revealRunnable = new Runnable() {
        @Override
        public void run() {
            revealWeb();
        }
    };

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AscendOverlayPlugin.class);
        super.onCreate(savedInstanceState);

        // When the screen turns off, stop showing over the lock screen (so the app never stays open on it)
        screenOffReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                clearAlarmFlags();
            }
        };
        ContextCompat.registerReceiver(
                this, screenOffReceiver, new IntentFilter(Intent.ACTION_SCREEN_OFF), ContextCompat.RECEIVER_NOT_EXPORTED);

        handleAlarmIntent(getIntent());
    }

    @Override
    public void onResume() {
        super.onResume();
        resumedNow = true;
        BlockService.startIfNeeded(this); // the app blocker, in case Android closed it
    }

    @Override
    public void onPause() {
        resumedNow = false;
        super.onPause();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAlarmIntent(intent);
    }

    @Override
    public void onDestroy() {
        if (screenOffReceiver != null) {
            try {
                unregisterReceiver(screenOffReceiver);
            } catch (IllegalArgumentException e) {
                // already gone
            }
            screenOffReceiver = null;
        }
        super.onDestroy();
    }

    // A Must do alarm started us: wake the screen, show over the lock screen, go to the Quests page
    private void handleAlarmIntent(Intent intent) {
        if (intent == null || !intent.getBooleanExtra("mustDoAlarm", false)) return;
        Log.d("AscendMustDo", "MainActivity got the alarm intent");
        intent.removeExtra("mustDoAlarm"); // so a screen rotation or restart does not repeat this

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Remember how we were opened, so closing the alert can put things back (see finishAlarm)
        if (intent.hasExtra("wasLocked")) {
            alarmWasLocked = intent.getBooleanExtra("wasLocked", false); // measured by the alarm before waking the screen
        } else {
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            alarmWasLocked = km != null && km.isKeyguardLocked();
        }
        alarmActive = true;
        alarmAlertShown = false;
        Log.d("AscendMustDo", "alarm opened the app, phone locked: " + alarmWasLocked);

        // The alert screen lives on the Home and Quests pages. On any other page, go to Quests.
        if (getBridge() == null) return;
        final WebView web = getBridge().getWebView();
        // The app's own start address (your hosted site's /www/ folder), so the page is found
        String base = getBridge().getAppUrl();
        if (base == null || base.isEmpty()) base = getBridge().getLocalUrl();
        if (!base.endsWith("/")) base = base + "/";
        final String quests = base + "quests.html";
        if (web == null) return;
        hideWebFor(4000); // plain dark screen (the alert's colour) until the alert is drawn
        // Give the page time to load and show its alert by itself. Only if it has not by then,
        // ask whether the page has the alert screen at all (Home and Quests do), and if not go to Quests.
        web.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (alarmAlertShown || !alarmActive) return;
                web.evaluateJavascript(
                        "(typeof checkMustDoAlerts === 'function')",
                        new ValueCallback<String>() {
                            @Override
                            public void onReceiveValue(String value) {
                                Log.d("AscendMustDo", "page has alert screen: " + value + " | quests url: " + quests);
                                if (!"true".equals(value) && !alarmAlertShown && alarmActive) {
                                    hideWebFor(4000);
                                    web.loadUrl(quests);
                                }
                            }
                        });
            }
        }, 2500);
    }

    // The page says its alert screen is on screen: uncover the page
    public void onAlertShown() {
        alarmAlertShown = true;
        revealWeb();
    }

    // Cover the page with a plain dark screen (same colour as the alert) so no page flashes by.
    // It is uncovered when the alert says it is on screen, or after `maxMs` at the latest.
    private void hideWebFor(long maxMs) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#0a0e1a"));
        getBridge().getWebView().setAlpha(0f);
        uiHandler.removeCallbacks(revealRunnable);
        uiHandler.postDelayed(revealRunnable, maxMs);
    }

    // Show the page again
    public void revealWeb() {
        uiHandler.removeCallbacks(revealRunnable);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setAlpha(1f);
        }
    }

    // An alert is about to close: cover the page first (only when an alarm opened the app)
    public void alertClosing() {
        if (alarmActive) hideWebFor(4000);
    }

    // The alert was closed (a button was tapped). Only does anything when an alarm opened the app.
    //  - phone was locked: back to the lock screen; after unlocking, Ascend is on its Home page
    //  - phone was unlocked (over another app): Ascend goes to the background
    public void finishAlarm() {
        if (!alarmActive) return;
        final boolean wasLocked = alarmWasLocked;
        clearAlarmFlags(); // also sets alarmActive = false
        hideWebFor(wasLocked ? 2500 : 800); // no page flash while the screen goes back to the lock screen / other app
        if (wasLocked) {
            if (getBridge() != null && getBridge().getWebView() != null) {
                String base = getBridge().getAppUrl();
                if (base == null || base.isEmpty()) base = getBridge().getLocalUrl();
                if (!base.endsWith("/")) base = base + "/";
                getBridge().getWebView().loadUrl(base + "index.html");
            }
        } else {
            moveTaskToBack(true);
        }
        Log.d("AscendMustDo", "alert closed, phone was locked: " + wasLocked);
    }

    // Back to normal: no more showing over the lock screen, screen may turn off again
    public void clearAlarmFlags() {
        alarmActive = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(false);
            setTurnScreenOn(false);
        } else {
            getWindow().clearFlags(
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
