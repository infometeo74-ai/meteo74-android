package fr.meteo74.android;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Discard the old version's badge even before the next launch, including offline. */
public final class UpdateInstalledReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent intent) {
        if(!Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction()))return;
        UpdateAlerts.refresh(context);
        UpdateCheckService.schedule(context);
    }
}
