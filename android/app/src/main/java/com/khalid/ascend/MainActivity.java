package com.khalid.ascend;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebView;

import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private BroadcastReceiver screenOffReceiver;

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

        // The alert screen lives on the Home and Quests pages. On any other page, go to Quests.
        if (getBridge() == null) return;
        final WebView web = getBridge().getWebView();
        // The app's own start address (your hosted site's /www/ folder), so the page is found
        String base = getBridge().getAppUrl();
        if (base == null || base.isEmpty()) base = getBridge().getLocalUrl();
        if (!base.endsWith("/")) base = base + "/";
        final String quests = base + "quests.html";
        if (web == null) return;
        web.post(new Runnable() {
            @Override
            public void run() {
                // Ask the page if it has the alert screen (Home and Quests do). Only go to the
                // Quests page when it does not, so nothing is reloaded for no reason.
                web.evaluateJavascript(
                        "(typeof checkMustDoAlerts === 'function')",
                        new ValueCallback<String>() {
                            @Override
                            public void onReceiveValue(String value) {
                                Log.d("AscendMustDo", "page has alert screen: " + value + " | quests url: " + quests);
                                if (!"true".equals(value)) {
                                    web.loadUrl(quests);
                                }
                            }
                        });
            }
        });
    }

    // Back to normal: no more showing over the lock screen, screen may turn off again
    public void clearAlarmFlags() {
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
