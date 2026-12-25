package com.khalid.ascend;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;

// The ringing of the Wake Up alarm: the phone's alarm sound, looping on the ALARM volume, plus vibration.
// It keeps ringing until stop() is called (the alert screen was answered) or 5 minutes pass.
//
// Swipe-away protection: the sound lives inside the Ascend app, so swiping Ascend out of Recents kills it.
// So every time the alarm rings, a backup alarm is also set for 1 minute later (an alarm-clock alarm, like the
// phone's own clock app). Answering the alert cancels it (stopAndCancelRetry). If Ascend was swiped away instead,
// the backup goes off, rings again and opens Ascend again, and sets the next one. It gives up after 15 minutes.
public class AlarmSound {
    private static final String TAG = "AscendAlarmSound";
    private static final long MAX_RING_MS = 5 * 60 * 1000;

    public static final String ACTION_RETRY = "com.khalid.ascend.MUSTDO_RETRY";
    private static final int RETRY_REQUEST_CODE = 777001;
    public static final long RETRY_EVERY_MS = 60 * 1000;
    public static final long RETRY_GIVE_UP_MS = 15 * 60 * 1000;

    private static MediaPlayer player = null;
    private static Vibrator vibrator = null;
    private static Handler handler = null;
    private static Runnable autoStop = null;

    public static synchronized void start(Context context) {
        stop(); // never two at once
        Context app = context.getApplicationContext();

        try {
            Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            if (uri != null) {
                MediaPlayer mp = new MediaPlayer();
                mp.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build());
                mp.setDataSource(app, uri);
                mp.setLooping(true);
                mp.prepare();
                mp.start();
                player = mp;
                Log.d(TAG, "ringing");
            }
        } catch (Exception e) {
            Log.e(TAG, "could not play the alarm sound", e);
            releasePlayer();
        }

        try {
            vibrator = (Vibrator) app.getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null && vibrator.hasVibrator()) {
                // wait 0, buzz 800, pause 600, repeat from the start.
                // Marked as an ALARM vibration: without that, Android may skip it.
                long[] pattern = new long[]{0, 800, 600};
                AudioAttributes alarmAttrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0), alarmAttrs);
                } else {
                    vibrator.vibrate(pattern, 0, alarmAttrs);
                }
                Log.d(TAG, "vibrating");
            }
        } catch (Exception e) {
            Log.e(TAG, "could not vibrate", e);
        }

        handler = new Handler(Looper.getMainLooper());
        autoStop = new Runnable() {
            @Override
            public void run() {
                AlarmSound.stop();
            }
        };
        handler.postDelayed(autoStop, MAX_RING_MS);
    }

    // Is the sound playing right now (in this running copy of the app)?
    public static synchronized boolean isRinging() {
        return player != null;
    }

    // The alert was answered (or the quest done): stop the sound AND cancel the backup alarm.
    public static void stopAndCancelRetry(Context context) {
        stop();
        cancelRetry(context);
    }

    // Sets the backup alarm for RETRY_EVERY_MS from now. firstAt = when this ringing first started.
    public static void scheduleRetry(Context context, String questId, String name, String kind, long firstAt) {
        try {
            long now = System.currentTimeMillis();
            if (now - firstAt >= RETRY_GIVE_UP_MS) {
                Log.d(TAG, "retry: giving up after 15 minutes");
                cancelRetry(context);
                return;
            }
            Context app = context.getApplicationContext();
            AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;

            Intent retry = new Intent(app, MustDoAlarmReceiver.class);
            retry.setAction(ACTION_RETRY);
            retry.putExtra("questId", questId == null ? "" : questId);
            retry.putExtra("name", name == null ? "Must do" : name);
            retry.putExtra("kind", kind == null ? "start" : kind);
            retry.putExtra("loud", true);
            retry.putExtra("firstAt", firstAt);
            PendingIntent pi = PendingIntent.getBroadcast(
                    app, RETRY_REQUEST_CODE, retry, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            // what tapping the alarm icon in the status bar opens
            Intent show = new Intent(app, MainActivity.class);
            PendingIntent showPi = PendingIntent.getActivity(
                    app, RETRY_REQUEST_CODE, show, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            long at = now + RETRY_EVERY_MS;
            try {
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, showPi), pi);
            } catch (SecurityException e) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
            Log.d(TAG, "retry set for 60 s from now");
        } catch (Exception e) {
            Log.e(TAG, "could not set the retry alarm", e);
        }
    }

    public static void cancelRetry(Context context) {
        try {
            Context app = context.getApplicationContext();
            AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent retry = new Intent(app, MustDoAlarmReceiver.class);
            retry.setAction(ACTION_RETRY);
            PendingIntent pi = PendingIntent.getBroadcast(
                    app, RETRY_REQUEST_CODE, retry, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
                Log.d(TAG, "retry cancelled");
            }
        } catch (Exception e) {
            Log.e(TAG, "could not cancel the retry alarm", e);
        }
    }

    public static synchronized void stop() {
        if (handler != null && autoStop != null) handler.removeCallbacks(autoStop);
        handler = null;
        autoStop = null;
        releasePlayer();
        try {
            if (vibrator != null) vibrator.cancel();
        } catch (Exception e) {
            // ignore
        }
        vibrator = null;
    }

    private static void releasePlayer() {
        if (player == null) return;
        try {
            if (player.isPlaying()) player.stop();
        } catch (Exception e) {
            // ignore
        }
        try {
            player.release();
        } catch (Exception e) {
            // ignore
        }
        player = null;
    }
}
