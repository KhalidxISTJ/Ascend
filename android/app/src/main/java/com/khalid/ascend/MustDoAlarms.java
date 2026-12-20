package com.khalid.ascend;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

// Sets and cancels the exact alarms for Must do quests.
// The web part sends the whole list every time; this class replaces the old list with it.
// The list is also saved, so it can be set again after the phone restarts.
public class MustDoAlarms {
    private static final String PREFS = "ascend_mustdo";
    private static final String KEY_ALARMS = "alarms";
    private static final int MAX_ALARMS = 60;
    public static final String ACTION = "com.khalid.ascend.MUSTDO_ALARM";

    public static boolean canScheduleExact(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    private static PendingIntent pendingFor(Context context, int index, JSONObject alarm) {
        Intent intent = new Intent(context, MustDoAlarmReceiver.class);
        intent.setAction(ACTION);
        if (alarm != null) {
            intent.putExtra("questId", alarm.optString("questId", ""));
            intent.putExtra("name", alarm.optString("name", "Must do"));
            intent.putExtra("kind", alarm.optString("kind", "start"));
            intent.putExtra("loud", alarm.optBoolean("loud", false));
        }
        return PendingIntent.getBroadcast(
                context, index, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static JSONArray readSaved(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            return new JSONArray(prefs.getString(KEY_ALARMS, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    public static void cancelAll(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        int count = readSaved(context).length();
        for (int i = 0; i < count; i++) {
            PendingIntent pi = pendingFor(context, i, null);
            am.cancel(pi);
            pi.cancel();
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_ALARMS, "[]").apply();
    }

    // Replaces every Must do alarm with this list. Past times are dropped. Returns how many were set.
    public static int replaceAll(Context context, JSONArray alarms) {
        cancelAll(context);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null || alarms == null) return 0;

        long now = System.currentTimeMillis();
        JSONArray kept = new JSONArray();
        for (int i = 0; i < alarms.length() && kept.length() < MAX_ALARMS; i++) {
            JSONObject alarm = alarms.optJSONObject(i);
            if (alarm == null) continue;
            if (alarm.optLong("at", 0) <= now) continue;
            kept.put(alarm);
        }

        boolean exact = canScheduleExact(context);
        for (int i = 0; i < kept.length(); i++) {
            JSONObject alarm = kept.optJSONObject(i);
            long at = alarm.optLong("at", 0);
            PendingIntent pi = pendingFor(context, i, alarm);
            try {
                if (exact) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); // a few minutes late at worst
                }
            } catch (SecurityException e) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        }

        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY_ALARMS, kept.toString()).apply();
        return kept.length();
    }

    // After a restart: set the saved list again
    public static void restoreSaved(Context context) {
        replaceAll(context, readSaved(context));
    }
}