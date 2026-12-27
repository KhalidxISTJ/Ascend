package com.khalid.ascend;

import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

// The rules of the app blocker (BlockService does the blocking).
// Settings: { on, limit: minutes a day for all apps together, extra: how often "5 more minutes" a day,
//             apps: [{ pkg, name }] }. Saved on this phone only.
// Stricter settings count at once. Looser ones (off, more time, fewer apps) only count from tomorrow,
// so he can't switch it off in the moment. On the very first day everything counts at once, to try it out.
public class AppBlocker {
    private static final String PREFS = "ascend_blocker";
    public static final long EXTRA_MS = 5 * 60 * 1000;

    // ---------- settings ----------

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONObject parse(String text) {
        try {
            return new JSONObject(text);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    static String dayKey(long time) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(time));
    }

    static long dayStart(long time, int plusDays) {
        Calendar day = Calendar.getInstance();
        day.setTimeInMillis(time);
        day.set(Calendar.HOUR_OF_DAY, 0);
        day.set(Calendar.MINUTE, 0);
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        day.add(Calendar.DAY_OF_MONTH, plusDays);
        return day.getTimeInMillis();
    }

    // The settings that count now. Settings that waited for today are switched on here.
    public static synchronized JSONObject active(Context context) {
        SharedPreferences p = prefs(context);
        String from = p.getString("pendingFrom", "");
        if (!from.isEmpty() && dayKey(System.currentTimeMillis()).compareTo(from) >= 0) {
            p.edit().putString("active", p.getString("pending", "{}")).remove("pending").remove("pendingFrom").commit();
        }
        return parse(p.getString("active", "{}"));
    }

    // The settings that wait for tomorrow, or null
    public static JSONObject pending(Context context) {
        SharedPreferences p = prefs(context);
        return p.getString("pendingFrom", "").isEmpty() ? null : parse(p.getString("pending", "{}"));
    }

    public static boolean isFirstDay(Context context) {
        String first = prefs(context).getString("firstDay", "");
        return first.isEmpty() || first.equals(dayKey(System.currentTimeMillis()));
    }

    public static synchronized void set(Context context, JSONObject next) {
        JSONObject now = active(context);
        SharedPreferences.Editor edit = prefs(context).edit();
        if (!now.optBoolean("on") || isFirstDay(context) || !isLooser(now, next)) {
            edit.putString("active", next.toString()).remove("pending").remove("pendingFrom");
            if (next.optBoolean("on") && prefs(context).getString("firstDay", "").isEmpty()) {
                edit.putString("firstDay", dayKey(System.currentTimeMillis()));
            }
        } else {
            edit.putString("pending", next.toString());
            edit.putString("pendingFrom", dayKey(dayStart(System.currentTimeMillis(), 1)));
        }
        edit.commit();
    }

    static boolean isLooser(JSONObject now, JSONObject next) {
        return !next.optBoolean("on")
                || next.optInt("limit") > now.optInt("limit")
                || next.optInt("extra") > now.optInt("extra")
                || !packages(next).containsAll(packages(now));
    }

    static Set<String> packages(JSONObject settings) {
        Set<String> set = new HashSet<>();
        JSONArray apps = settings.optJSONArray("apps");
        for (int i = 0; apps != null && i < apps.length(); i++) {
            JSONObject app = apps.optJSONObject(i);
            if (app != null && !app.optString("pkg", "").isEmpty()) set.add(app.optString("pkg", ""));
        }
        return set;
    }

    // "YouTube", or for null all of them: "YouTube and Instagram"
    static String nameOf(JSONObject settings, String pkg) {
        JSONArray apps = settings.optJSONArray("apps");
        StringBuilder all = new StringBuilder();
        for (int i = 0; apps != null && i < apps.length(); i++) {
            JSONObject app = apps.optJSONObject(i);
            if (app == null) continue;
            String name = app.optString("name", "This app");
            if (app.optString("pkg", "").equals(pkg)) return name;
            if (all.length() > 0) all.append(i == apps.length() - 1 ? " and " : ", ");
            all.append(name);
        }
        return all.toString();
    }

    public static boolean isSupported() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P;
    }

    // Can it work right now: switched on, and both permissions allowed
    public static boolean canRun(Context context) {
        return isSupported() && active(context).optBoolean("on")
                && PhoneTime.isAllowed(context) && Settings.canDrawOverlays(context);
    }

    // ---------- 5 more minutes ----------

    public static synchronized int extrasLeft(Context context, JSONObject settings) {
        SharedPreferences p = prefs(context);
        boolean today = p.getString("extraDay", "").equals(dayKey(System.currentTimeMillis()));
        return Math.max(0, settings.optInt("extra") - (today ? p.getInt("extraUsed", 0) : 0));
    }

    public static synchronized boolean takeExtra(Context context, JSONObject settings) {
        if (extrasLeft(context, settings) <= 0) return false;
        SharedPreferences p = prefs(context);
        long now = System.currentTimeMillis();
        String today = dayKey(now);
        int used = p.getString("extraDay", "").equals(today) ? p.getInt("extraUsed", 0) : 0;
        p.edit().putString("extraDay", today).putInt("extraUsed", used + 1).putLong("extraUntil", now + EXTRA_MS).commit();
        return true;
    }

    public static boolean inExtra(Context context) {
        long left = prefs(context).getLong("extraUntil", 0) - System.currentTimeMillis();
        return left > 0 && left <= EXTRA_MS;
    }

    // ---------- counting ----------

    // Which app is on screen, and how long the chosen apps were on screen today
    public static class Counter {
        // Same numbers as in UsageEvents.Event
        static final int RESUMED = 1;
        static final int PAUSED = 2;
        static final int SCREEN_OFF = 16;
        static final int STOPPED = 23;
        static final int SHUTDOWN = 26;

        final Set<String> apps;
        final long dayStart;
        String top = null;       // app on screen, null = none
        String topClass = null;
        long since = 0;
        long done = 0;

        Counter(Set<String> apps, long dayStart) {
            this.apps = apps;
            this.dayStart = dayStart;
        }

        Counter copy() {
            Counter c = new Counter(apps, dayStart);
            c.top = top;
            c.topClass = topClass;
            c.since = since;
            c.done = done;
            return c;
        }

        void feed(long time, int type, String pkg, String cls) {
            if (type == RESUMED) {
                close(time);
                top = pkg;
                topClass = cls;
                since = time;
            } else if (type == SCREEN_OFF || type == SHUTDOWN) {
                close(time);
            } else if ((type == PAUSED || type == STOPPED) && top != null && top.equals(pkg)
                    && (topClass == null || topClass.equals(cls))) {
                close(time);
            }
        }

        private void close(long time) {
            done += running(time);
            top = null;
            topClass = null;
        }

        private long running(long time) {
            if (top == null || !apps.contains(top)) return 0;
            return Math.max(0, time - Math.max(since, dayStart));
        }

        long used(long now) {
            return done + running(now);
        }
    }

    // Feeds the events from <= time < to
    static void read(Context context, Counter counter, long from, long to) {
        UsageStatsManager manager = (UsageStatsManager) context.getSystemService(Context.USAGE_STATS_SERVICE);
        UsageEvents events = manager == null || to <= from ? null : manager.queryEvents(from, to);
        if (events == null) return;
        UsageEvents.Event event = new UsageEvents.Event();
        while (events.hasNextEvent()) {
            events.getNextEvent(event);
            counter.feed(event.getTimeStamp(), event.getEventType(), event.getPackageName(), event.getClassName());
        }
    }

    // Everything from today up to `to`. Starts a bit earlier, to know which app was open at midnight.
    static Counter countToday(Context context, Set<String> apps, long now, long to) {
        long start = dayStart(now, 0);
        Counter counter = new Counter(apps, start);
        read(context, counter, start - 6 * 60 * 60 * 1000, to);
        return counter;
    }
}
