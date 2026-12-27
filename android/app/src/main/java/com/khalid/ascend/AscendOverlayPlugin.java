package com.khalid.ascend;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;

// Lets the web part of Ascend check and ask for "Display over other apps",
// set the exact alarms for Must do quests, read how long the phone was used, and set the app blocker (Phone time page).
@CapacitorPlugin(name = "AscendOverlay")
public class AscendOverlayPlugin extends Plugin {

    @PluginMethod
    public void canDraw(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", Settings.canDrawOverlays(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void requestDraw(PluginCall call) {
        Intent intent = new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + getContext().getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    // alarms: [{ at: <ms>, questId: "...", name: "...", kind: "start"|"snooze"|"checkin"|"back" }, ...]
    // Replaces ALL earlier Must do alarms with this list.
    @PluginMethod
    public void setMustDoAlarms(PluginCall call) {
        JSArray alarms = call.getArray("alarms");
        if (alarms == null) {
            call.reject("alarms is missing");
            return;
        }
        int count = MustDoAlarms.replaceAll(getContext(), alarms);
        JSObject result = new JSObject();
        result.put("count", count);
        result.put("exact", MustDoAlarms.canScheduleExact(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void cancelMustDoAlarms(PluginCall call) {
        MustDoAlarms.cancelAll(getContext());
        call.resolve();
    }

    // The alert screen was closed: go back to the lock screen / the app he was in (only if an alarm opened Ascend)
    @PluginMethod
    public void alertClosed(PluginCall call) {
        if (getActivity() instanceof MainActivity) {
            final MainActivity activity = (MainActivity) getActivity();
            activity.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    activity.finishAlarm();
                }
            });
        }
        call.resolve();
    }

    // The alert is on screen: uncover the page (see MainActivity.hideWebFor)
    @PluginMethod
    public void alertShown(PluginCall call) {
        if (getActivity() instanceof MainActivity) {
            final MainActivity activity = (MainActivity) getActivity();
            activity.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    activity.onAlertShown();
                }
            });
        }
        call.resolve();
    }

    // The alert is about to close: cover the page so nothing flashes (see MainActivity.alertClosing)
    @PluginMethod
    public void alertClosing(PluginCall call) {
        if (getActivity() instanceof MainActivity) {
            final MainActivity activity = (MainActivity) getActivity();
            activity.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    activity.alertClosing();
                }
            });
        }
        call.resolve();
    }

    // Stops the ringing of the Wake Up alarm
    @PluginMethod
    public void stopAlarmSound(PluginCall call) {
        AlarmSound.stopAndCancelRetry(getContext());
        call.resolve();
    }

    @PluginMethod
    public void canExactAlarms(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", MustDoAlarms.canScheduleExact(getContext()));
        call.resolve(result);
    }

    // { supported, granted, days: [{ date: "YYYY-MM-DD", minutes, complete }] }, oldest day first, today last.
    // Days Android no longer knows are left out.
    @PluginMethod
    public void getPhoneTime(PluginCall call) {
        JSObject result = new JSObject();
        boolean granted = PhoneTime.isSupported() && PhoneTime.isAllowed(getContext());
        JSArray list = new JSArray();
        if (granted) {
            try {
                SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
                List<PhoneTime.Day> days = PhoneTime.lastDays(getContext(), 8);
                for (int i = 0; i < days.size(); i++) {
                    PhoneTime.Day day = days.get(i);
                    if (!day.known) continue;
                    JSObject item = new JSObject();
                    item.put("date", format.format(new Date(day.start)));
                    item.put("minutes", Math.round(day.usedMs / 60000.0));
                    item.put("complete", i < days.size() - 1);
                    list.put(item);
                }
            } catch (RuntimeException error) {
                call.reject("Could not read the phone time: " + error.getMessage());
                return;
            }
        }
        result.put("supported", PhoneTime.isSupported());
        result.put("granted", granted);
        result.put("days", list);
        call.resolve(result);
    }

    // { supported, usage, overlay, running, firstDay, usedMinutes, active: {...}, pending: {...} or missing }
    // See AppBlocker for what the settings hold.
    @PluginMethod
    public void getBlocker(PluginCall call) {
        call.resolve(blockerState());
    }

    // settings: { on, limit, extra, apps: [{ pkg, name }] }. Resolves with the same as getBlocker.
    @PluginMethod
    public void setBlocker(PluginCall call) {
        JSObject settings = call.getObject("settings");
        if (settings == null || settings.optInt("limit") < 1 || AppBlocker.packages(settings).isEmpty()) {
            call.reject("settings are missing");
            return;
        }
        AppBlocker.set(getContext(), settings);
        BlockService.startIfNeeded(getContext());
        call.resolve(blockerState());
    }

    private JSObject blockerState() {
        JSObject result = new JSObject();
        boolean supported = AppBlocker.isSupported();
        boolean usage = supported && PhoneTime.isAllowed(getContext());
        JSONObject active = AppBlocker.active(getContext());
        result.put("supported", supported);
        result.put("usage", usage);
        result.put("overlay", Settings.canDrawOverlays(getContext()));
        result.put("running", BlockService.isRunning());
        result.put("firstDay", AppBlocker.isFirstDay(getContext()));
        result.put("active", active);
        JSONObject pending = AppBlocker.pending(getContext());
        if (pending != null) result.put("pending", pending);
        long used = 0;
        if (usage) {
            long now = System.currentTimeMillis();
            used = AppBlocker.countToday(getContext(), AppBlocker.packages(active), now, now + 1000).used(now);
        }
        result.put("usedMinutes", used / 60000);
        return result;
    }

    // Opens the phone's "Usage access" settings
    @PluginMethod
    public void requestPhoneTime(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException error) {
            call.reject("Usage access settings not found");
        }
    }
}
