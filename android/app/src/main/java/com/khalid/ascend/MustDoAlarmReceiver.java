package com.khalid.ascend;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.graphics.PixelFormat;
import android.os.Build;
import android.util.Log;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;

// Runs when a Must do alarm goes off, even if Ascend is closed.
// Opens Ascend over the lock screen (and wakes the screen). Also shows a loud notification as a backup:
// if Android blocks the direct start, the notification's full-screen intent or a tap does the same thing.
public class MustDoAlarmReceiver extends BroadcastReceiver {
    private static final String CHANNEL_ID = "ascend_mustdo_alarm";
    private static final String LOUD_CHANNEL_ID = "ascend_wake_alarm"; // no notification sound: the alarm sound plays instead
    private static final String TAG = "AscendMustDo";

    @Override
    public void onReceive(Context context, Intent intent) {
        BlockService.startIfNeeded(context); // the app blocker, in case Android closed it
        String name = intent.getStringExtra("name");
        String kind = intent.getStringExtra("kind");
        String questId = intent.getStringExtra("questId");
        boolean loud = intent.getBooleanExtra("loud", false);
        if (name == null || name.isEmpty()) name = "Must do";
        if (kind == null) kind = "start";
        // The Wake Up backup alarm (set when the alarm rang; cancelled when the alert is answered)
        boolean isRetry = AlarmSound.ACTION_RETRY.equals(intent.getAction());
        long firstAt = intent.getLongExtra("firstAt", System.currentTimeMillis());
        Log.d(TAG, "alarm fired: kind=" + kind + " name=" + name + " retry=" + isRetry + " sdk=" + Build.VERSION.SDK_INT);

        if (isRetry) {
            // Ask for the next backup first, so a crash below can never end the chain early
            AlarmSound.scheduleRetry(context, questId, name, kind, firstAt);
            if (MainActivity.isResumedNow()) {
                // Ascend is on screen, so the alert is up: only make sure it is still ringing
                if (!AlarmSound.isRinging()) AlarmSound.start(context);
                Log.d(TAG, "retry: Ascend is on screen, nothing to reopen");
                return;
            }
            Log.d(TAG, "retry: Ascend was swiped away or left, ringing and opening it again");
        }

        String title;
        if (kind.equals("checkin")) {
            title = "Still doing it? " + name;
        } else if (kind.equals("snooze")) {
            title = "Snooze is over: " + name;
        } else if (kind.equals("back")) {
            title = "Time is up: " + name;
        } else {
            title = "Time to start: " + name;
        }

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "Must do alarms", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Alarms for Must do quests");
            nm.createNotificationChannel(channel);

            NotificationChannel loudChannel = new NotificationChannel(
                    LOUD_CHANNEL_ID, "Wake Up alarm", NotificationManager.IMPORTANCE_HIGH);
            loudChannel.setDescription("The Wake Up alarm (the sound is played by Ascend itself)");
            loudChannel.setSound(null, null);
            loudChannel.enableVibration(false);
            nm.createNotificationChannel(loudChannel);
        }

        if (loud) {
            AlarmSound.start(context);
            if (!isRetry) AlarmSound.scheduleRetry(context, questId, name, kind, System.currentTimeMillis());
        }

        Intent open = new Intent(context, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra("mustDoAlarm", true);
        open.putExtra("questId", questId == null ? "" : questId);
        PendingIntent content = PendingIntent.getActivity(
                context, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        // Open Ascend now. Android only lets a background app do that if it already has a window on
        // screen, so: wake the screen, show a 1-pixel invisible overlay, then open Ascend.
        // Was the phone locked / screen off BEFORE we wake it? (checked here, before the wake lock)
        boolean lockedNow = false;
        try {
            KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
            PowerManager pm0 = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            boolean locked = km != null && km.isKeyguardLocked();
            boolean screenOff = pm0 != null && !pm0.isInteractive();
            lockedNow = locked || screenOff;
            Log.d(TAG, "before waking: keyguard locked=" + locked + ", screen off=" + screenOff);
        } catch (Exception e) {
            Log.e(TAG, "lock check failed", e);
        }
        open.putExtra("wasLocked", lockedNow);
        openAscendWithOverlay(context, open);

        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder = new Notification.Builder(context, loud ? LOUD_CHANNEL_ID : CHANNEL_ID);
        } else {
            builder = new Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH);
        }
        builder.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle(title)
                .setContentText("Tap to open Ascend and start.")
                .setContentIntent(content)
                .setFullScreenIntent(content, true) // lets it open over a locked screen
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_ALARM);

        int id = 900000 + (Math.abs((questId == null ? name : questId).hashCode()) % 90000);
        nm.notify(id, builder.build());
    }

    private void openAscendWithOverlay(final Context context, final Intent open) {
        final PendingResult pending = goAsync();
        final Handler handler = new Handler(Looper.getMainLooper());

        // 1) wake the screen for a while
        PowerManager.WakeLock wake = null;
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wake = pm.newWakeLock(
                        PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                        "ascend:mustdo");
                wake.acquire(20000);
            }
            Log.d(TAG, "wake lock acquired: " + (wake != null));
        } catch (Exception e) {
            Log.e(TAG, "wake lock failed", e);
            wake = null;
        }
        final PowerManager.WakeLock wakeLock = wake;

        // 2) a 1-pixel invisible overlay (needs "display over other apps")
        final WindowManager wm = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
        View dot = null;
        try {
            if (wm != null && Settings.canDrawOverlays(context)) {
                dot = new View(context);
                int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                        : WindowManager.LayoutParams.TYPE_PHONE;
                WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                        1, 1, type,
                        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                                | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                        PixelFormat.TRANSLUCENT);
                lp.gravity = Gravity.TOP | Gravity.START;
                wm.addView(dot, lp);
                Log.d(TAG, "overlay dot added");
            } else {
                Log.d(TAG, "overlay NOT added: canDrawOverlays=" + Settings.canDrawOverlays(context));
            }
        } catch (Exception e) {
            Log.e(TAG, "overlay failed", e);
            dot = null;
        }
        final View overlayDot = dot;

        // 3) a moment later (so the overlay counts as visible) open Ascend
        handler.postDelayed(new Runnable() {
            @Override
            public void run() {
                try {
                    context.startActivity(open);
                    Log.d(TAG, "startActivity called (no exception)");
                } catch (Exception e) {
                    Log.e(TAG, "startActivity blocked", e);
                }
            }
        }, 250);

        // 4) clean up: remove the overlay, let the screen lock go, finish the receiver
        handler.postDelayed(new Runnable() {
            @Override
            public void run() {
                try {
                    if (overlayDot != null && wm != null) wm.removeView(overlayDot);
                } catch (Exception e) {
                    // already gone
                }
                try {
                    if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
                } catch (Exception e) {
                    // already released
                }
                pending.finish();
            }
        }, 5000);
    }
}
