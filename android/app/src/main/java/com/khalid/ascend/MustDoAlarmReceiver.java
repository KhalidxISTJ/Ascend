package com.khalid.ascend;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

// Runs when a Must do alarm goes off, even if Ascend is closed.
// Opens Ascend over the lock screen (and wakes the screen). Also shows a loud notification as a backup:
// if Android blocks the direct start, the notification's full-screen intent or a tap does the same thing.
public class MustDoAlarmReceiver extends BroadcastReceiver {
    private static final String CHANNEL_ID = "ascend_mustdo_alarm";

    @Override
    public void onReceive(Context context, Intent intent) {
        String name = intent.getStringExtra("name");
        String kind = intent.getStringExtra("kind");
        String questId = intent.getStringExtra("questId");
        if (name == null || name.isEmpty()) name = "Must do";
        if (kind == null) kind = "start";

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
        }

        Intent open = new Intent(context, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra("mustDoAlarm", true);
        open.putExtra("questId", questId == null ? "" : questId);
        PendingIntent content = PendingIntent.getActivity(
                context, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        // Try to open Ascend right now (allowed because "display over other apps" is on)
        try {
            context.startActivity(open);
        } catch (Exception e) {
            // blocked: the notification below still comes
        }

        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder = new Notification.Builder(context, CHANNEL_ID);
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
}
