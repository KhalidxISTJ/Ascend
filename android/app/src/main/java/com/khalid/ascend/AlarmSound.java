package com.khalid.ascend;

import android.content.Context;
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
public class AlarmSound {
    private static final String TAG = "AscendAlarmSound";
    private static final long MAX_RING_MS = 5 * 60 * 1000;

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
