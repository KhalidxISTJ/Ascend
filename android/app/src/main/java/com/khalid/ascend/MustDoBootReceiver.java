package com.khalid.ascend;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

// After the phone restarts, Android forgets all alarms. This sets the saved Must do alarms again
// and starts the app blocker again.
public class MustDoBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        MustDoAlarms.restoreSaved(context);
        BlockService.startIfNeeded(context); // the app blocker
    }
}

