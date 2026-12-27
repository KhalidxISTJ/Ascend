package com.khalid.ascend;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.os.Build;
import android.os.Process;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;

// How long the phone was used on each of the last days: the time the screen was on AND unlocked.
// Needs "Usage access", which he allows once in the phone's settings.
// Android only keeps these events for about a week, so older days are not known.
public class PhoneTime {
    // Same numbers as in UsageEvents.Event (they exist since Android 9)
    static final int SCREEN_ON = 15;
    static final int SCREEN_OFF = 16;
    static final int LOCKED = 17;
    static final int UNLOCKED = 18;
    static final int SHUTDOWN = 26;

    public static class Day {
        public long start;       // midnight
        public long usedMs;
        public boolean known;    // false when Android has no events from before this day
    }

    public static boolean isSupported() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P;
    }

    @SuppressWarnings("deprecation")
    public static boolean isAllowed(Context context) {
        AppOpsManager ops = (AppOpsManager) context.getSystemService(Context.APP_OPS_SERVICE);
        if (ops == null) return false;
        int mode = ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName());
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    // The last `count` days, oldest first. The last one is today so far.
    public static List<Day> lastDays(Context context, int count) {
        long now = System.currentTimeMillis();
        long[] edges = dayEdges(now, count);
        List<long[]> events = new ArrayList<>();
        UsageStatsManager manager = (UsageStatsManager) context.getSystemService(Context.USAGE_STATS_SERVICE);
        // One day more than needed, to know if the screen was on at the first midnight
        UsageEvents raw = manager == null ? null : manager.queryEvents(edges[0] - 24L * 60 * 60 * 1000, now);
        if (raw != null) {
            UsageEvents.Event event = new UsageEvents.Event();
            while (raw.hasNextEvent()) {
                raw.getNextEvent(event);
                events.add(new long[] { event.getTimeStamp(), event.getEventType() });
            }
        }
        return count(events, edges, now);
    }

    // count + 1 midnights: the start of every day, and the end of today
    static long[] dayEdges(long now, int count) {
        long[] edges = new long[count + 1];
        for (int i = 0; i <= count; i++) {
            Calendar day = Calendar.getInstance();
            day.setTimeInMillis(now);
            day.set(Calendar.HOUR_OF_DAY, 0);
            day.set(Calendar.MINUTE, 0);
            day.set(Calendar.SECOND, 0);
            day.set(Calendar.MILLISECOND, 0);
            day.add(Calendar.DAY_OF_MONTH, i - count + 1);
            edges[i] = day.getTimeInMillis();
        }
        return edges;
    }

    // events: { time, type }, oldest first
    static List<Day> count(List<long[]> events, long[] edges, long now) {
        List<Day> days = new ArrayList<>();
        for (int i = 0; i < edges.length - 1; i++) {
            Day day = new Day();
            day.start = edges[i];
            day.known = !events.isEmpty() && events.get(0)[0] <= edges[i];
            days.add(day);
        }
        boolean on = false;
        boolean locked = false;
        long since = -1; // in use since then, -1 = not in use
        for (long[] event : events) {
            int type = (int) event[1];
            if (type == SCREEN_ON) on = true;
            else if (type == SCREEN_OFF) on = false;
            else if (type == LOCKED) locked = true;
            else if (type == UNLOCKED) locked = false;
            // (The "started" event is left out on purpose: Android writes it at the first unlock,
            // after the screen went on, so it would hide the first minutes after a restart.)
            else if (type == SHUTDOWN) on = false;
            else continue;
            boolean used = on && !locked;
            if (used && since < 0) since = event[0];
            if (!used && since >= 0) {
                add(days, edges, since, event[0]);
                since = -1;
            }
        }
        if (since >= 0) add(days, edges, since, now);
        return days;
    }

    // Splits a stretch at midnight
    private static void add(List<Day> days, long[] edges, long from, long to) {
        for (int i = 0; i < days.size(); i++) {
            long part = Math.min(to, edges[i + 1]) - Math.max(from, edges[i]);
            if (part > 0) days.get(i).usedMs += part;
        }
    }
}
