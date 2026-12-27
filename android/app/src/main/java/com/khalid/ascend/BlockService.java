package com.khalid.ascend;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.util.Set;

// The app blocker. While the screen is on it looks once a second which app is open. When the time for the
// chosen apps is used up, a full screen covers them. It does nothing while the screen is off.
public class BlockService extends Service {
    private static final String TAG = "AscendBlocker";
    private static final String CHANNEL_ID = "ascend_blocker";
    private static final int NOTIFICATION_ID = 90400;
    private static final long TICK_MS = 1000;
    private static final long SETTLE_MS = 5000;      // Android can write an event a moment late
    private static final long KEEP_MS = 20000;
    private static final long WARN_MS = 5 * 60 * 1000;
    private static final String YOUTUBE = "com.google.android.youtube";

    private static volatile boolean running = false;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private HandlerThread thread;
    private Handler worker;
    private BroadcastReceiver screenReceiver;

    private volatile String shownText = "";

    // used on the worker thread only
    private AppBlocker.Counter base;  // everything before baseTo
    private long baseTo = 0;
    private String baseKey = "";
    private String warnedDay = "";

    // used on the main thread only
    private View cover;
    private String coverKey = "";
    private long homeTappedAt = 0;
    private long letGoUntil = 0;

    public static boolean isRunning() {
        return running;
    }

    // Starts it if it is switched on and allowed. Safe to call any time.
    public static void startIfNeeded(Context context) {
        try {
            Context app = context.getApplicationContext();
            if (!AppBlocker.canRun(app)) return; // a running service notices this itself and stops
            ContextCompat.startForegroundService(app, new Intent(app, BlockService.class));
        } catch (Exception e) {
            Log.e(TAG, "could not start", e);
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        thread = new HandlerThread("ascend-blocker");
        thread.start();
        worker = new Handler(thread.getLooper());
        screenReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (Intent.ACTION_SCREEN_ON.equals(intent.getAction())) wakeUp();
                else worker.removeCallbacks(tick);
            }
        };
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        ContextCompat.registerReceiver(this, screenReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            Notification notification = notification(shownText.isEmpty() ? "On" : shownText);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception e) {
            Log.e(TAG, "could not go to the foreground", e);
            stopSelf();
            return START_NOT_STICKY;
        }
        running = true;
        wakeUp();
        return START_STICKY; // Android starts it again if it had to close it
    }

    @Override
    public void onDestroy() {
        running = false;
        if (worker != null) worker.removeCallbacks(tick);
        if (thread != null) thread.quitSafely();
        if (screenReceiver != null) {
            try {
                unregisterReceiver(screenReceiver);
            } catch (IllegalArgumentException e) {
                // already gone
            }
        }
        hideCover();
        super.onDestroy();
    }

    private void wakeUp() {
        worker.removeCallbacks(tick);
        worker.post(tick);
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            boolean again = true;
            try {
                again = look();
            } catch (Exception e) {
                // Never leave the cover up when something is wrong
                Log.e(TAG, "check failed", e);
                ui.post(new Runnable() {
                    @Override
                    public void run() {
                        hideCover();
                    }
                });
            }
            worker.removeCallbacks(this);
            if (again) worker.postDelayed(this, TICK_MS);
        }
    };

    // One check, on the worker thread. false = no next check (screen off or switched off).
    private boolean look() {
        PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (power != null && !power.isInteractive()) return false; // screen on starts it again
        if (!AppBlocker.canRun(this)) {
            stopSelf();
            return false;
        }

        final long now = System.currentTimeMillis();
        final JSONObject settings = AppBlocker.active(this);
        final Set<String> apps = AppBlocker.packages(settings);
        final String today = AppBlocker.dayKey(now);

        String key = today + apps;
        if (base == null || !key.equals(baseKey) || now < baseTo) {
            baseTo = now - SETTLE_MS;
            base = AppBlocker.countToday(this, apps, now, baseTo);
            baseKey = key;
        } else if (now - baseTo > KEEP_MS) {
            AppBlocker.read(this, base, baseTo, now - SETTLE_MS);
            baseTo = now - SETTLE_MS;
        }
        AppBlocker.Counter live = base.copy();
        AppBlocker.read(this, live, baseTo, now + 1000);

        final long used = live.used(now);
        final long limit = settings.optInt("limit") * 60000L;
        final String top = live.top;
        final boolean open = top != null && apps.contains(top);
        final boolean block = open && used >= limit && !AppBlocker.inExtra(this);

        String text = length(used) + " of " + length(limit) + " used today";
        if (!text.equals(shownText)) {
            shownText = text;
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) manager.notify(NOTIFICATION_ID, notification(text));
        }

        final boolean warn = open && !block && limit > WARN_MS && used < limit && limit - used <= WARN_MS && !today.equals(warnedDay);
        if (warn) warnedDay = today;

        ui.post(new Runnable() {
            @Override
            public void run() {
                if (!running) return;
                if (warn) {
                    Toast.makeText(BlockService.this, "5 minutes left for " + AppBlocker.nameOf(settings, null), Toast.LENGTH_LONG).show();
                }
                if (block) showCover(settings, top, limit);
                else hideCover();
            }
        });
        return true;
    }

    // "45m", "2h", "1h 5m"
    static String length(long ms) {
        long minutes = Math.max(0, ms) / 60000;
        if (minutes < 60) return minutes + "m";
        return minutes % 60 == 0 ? minutes / 60 + "h" : minutes / 60 + "h " + minutes % 60 + "m";
    }

    // ---------- the cover (main thread) ----------

    private void showCover(final JSONObject settings, String pkg, long limit) {
        long now = System.currentTimeMillis();
        if (now < letGoUntil) return;
        if (cover != null && homeTappedAt > 0 && now - homeTappedAt > 3000) {
            // Go home did not work: never trap him behind the cover
            hideCover();
            letGoUntil = now + 10000;
            return;
        }
        int extras = AppBlocker.extrasLeft(this, settings);
        String key = pkg + extras;
        if (cover != null && key.equals(coverKey)) return;
        hideCover();

        WindowManager windows = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        if (windows == null) return;
        String all = AppBlocker.nameOf(settings, null);

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#0a0e1a"));
        box.setPadding(dp(28), dp(28), dp(28), dp(28));
        box.addView(text(AppBlocker.nameOf(settings, pkg) + " is done for today", 26, "#ffffff", true));
        box.addView(text("You used your " + length(limit) + " for " + all + ". It opens again at midnight.", 16, "#9ca3af", false));

        Button home = button("Go home", "#16a34a");
        home.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                homeTappedAt = System.currentTimeMillis();
                try {
                    // The cover stays until the home screen is really there
                    startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                } catch (Exception e) {
                    Log.e(TAG, "could not go home", e);
                }
            }
        });
        box.addView(home);

        if (extras > 0) {
            Button more = button("5 more minutes (" + extras + " left today)", "#1f2937");
            more.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View view) {
                    AppBlocker.takeExtra(BlockService.this, settings);
                    hideCover();
                }
            });
            box.addView(more);
        }

        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.OPAQUE);
        params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        try {
            windows.addView(box, params);
            cover = box;
            coverKey = key;
            homeTappedAt = 0;
            if (YOUTUBE.equals(pkg)) pauseVideo();
        } catch (Exception e) {
            Log.e(TAG, "could not show the cover", e);
        }
    }

    private void hideCover() {
        if (cover == null) return;
        try {
            WindowManager windows = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
            if (windows != null) windows.removeView(cover);
        } catch (Exception e) {
            Log.e(TAG, "could not remove the cover", e);
        }
        cover = null;
        coverKey = "";
        homeTappedAt = 0;
    }

    // Like the pause button of headphones, so the video does not keep playing behind the cover
    private void pauseVideo() {
        AudioManager audio = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (audio == null || !audio.isMusicActive()) return;
        audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PAUSE));
        audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_MEDIA_PAUSE));
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private LinearLayout.LayoutParams row(int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(top);
        return params;
    }

    private TextView text(String value, int size, String color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(Color.parseColor(color));
        view.setGravity(Gravity.CENTER);
        if (bold) view.setTypeface(view.getTypeface(), android.graphics.Typeface.BOLD);
        view.setLayoutParams(row(10));
        return view;
    }

    private Button button(String value, String color) {
        Button view = new Button(this);
        view.setText(value);
        view.setAllCaps(false);
        view.setTextSize(17);
        view.setTextColor(Color.WHITE);
        view.setMinHeight(dp(56));
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(Color.parseColor(color));
        shape.setCornerRadius(dp(12));
        view.setBackground(shape);
        view.setLayoutParams(row(18));
        return view;
    }

    // ---------- the quiet notification Android asks for ----------

    private Notification notification(String text) {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "App blocker", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Shows that the app blocker is on");
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }
        PendingIntent open = PendingIntent.getActivity(
                this, 2, new Intent(this, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_lock)
                .setContentTitle("App blocker")
                .setContentText(text)
                .setContentIntent(open)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .build();
    }
}
