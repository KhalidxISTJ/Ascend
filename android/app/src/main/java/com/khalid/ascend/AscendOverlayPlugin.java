package com.khalid.ascend;

import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Lets the web part of Ascend check and ask for "Display over other apps",
// and set the exact alarms for Must do quests.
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
}
