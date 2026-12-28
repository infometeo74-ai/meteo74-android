package fr.meteo74.android;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONObject;

/** Main-thread state. Dismissing a notification never dismisses the settings badge. */
final class UpdateAlerts {
    static final String OPEN="fr.meteo74.android.SHOW_UPDATE";
    static final String AVAILABLE="available";
    private static final String VERSION="version", ANNOUNCED="announced";
    private static final String CHANNEL="app_updates";
    private static final int NOTICE=74;

    private UpdateAlerts(){}

    static SharedPreferences prefs(Context context){
        return context.getSharedPreferences("app-updates",Context.MODE_PRIVATE);
    }

    static boolean available(Context context){
        return prefs(context).getInt(AVAILABLE,0)>UpdateConfig.VERSION_CODE;
    }

    /** Only valid responses reach this point. Network errors leave the last good result intact. */
    static void record(Context context,JSONObject release,boolean manual){
        int code=release.optInt("versionCode");
        SharedPreferences store=prefs(context);
        if(code<=UpdateConfig.VERSION_CODE){
            clear(context,store);
            return;
        }
        SharedPreferences.Editor edit=store.edit().putInt(AVAILABLE,code)
            .putString(VERSION,release.optString("versionName"));
        // The user is already looking at the release dialog during a manual check.
        if(manual)edit.putInt(ANNOUNCED,code);
        edit.apply();
        if(manual)cancel(context);
        else refresh(context);
    }

    static void refresh(Context context){
        SharedPreferences store=prefs(context);
        int code=store.getInt(AVAILABLE,0);
        if(code<=UpdateConfig.VERSION_CODE){
            clear(context,store);
            return;
        }
        if(store.getInt(ANNOUNCED,0)==code)return;
        if(Build.VERSION.SDK_INT>=33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                !=PackageManager.PERMISSION_GRANTED)return;
        try {
            NotificationManager manager=context.getSystemService(NotificationManager.class);
            if(manager==null||!manager.areNotificationsEnabled())return;
            Notification.Builder builder;
            if(Build.VERSION.SDK_INT>=26){
                manager.createNotificationChannel(new NotificationChannel(CHANNEL,
                    "Mises à jour de Météo74",NotificationManager.IMPORTANCE_DEFAULT));
                NotificationChannel channel=manager.getNotificationChannel(CHANNEL);
                if(channel==null||channel.getImportance()==NotificationManager.IMPORTANCE_NONE)return;
                builder=new Notification.Builder(context,CHANNEL);
            }else builder=new Notification.Builder(context);
            Intent open=new Intent(context,MainActivity.class).setAction(OPEN)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent tap=PendingIntent.getActivity(context,NOTICE,open,
                PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            manager.notify(NOTICE,builder
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setColor(0xff1276ad)
                .setContentTitle("Mise à jour disponible")
                .setContentText("Météo74 "+store.getString(VERSION,"")+" · Voir les nouveautés et télécharger")
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build());
            store.edit().putInt(ANNOUNCED,code).apply();
        }catch(SecurityException ignored){
            // Permission can be revoked while posting. The badge remains usable.
        }
    }

    private static void clear(Context context,SharedPreferences store){
        if(!store.contains(AVAILABLE))return;
        store.edit().remove(AVAILABLE).remove(VERSION).apply();
        cancel(context);
    }

    private static void cancel(Context context){
        NotificationManager manager=context.getSystemService(NotificationManager.class);
        if(manager!=null)manager.cancel(NOTICE);
    }
}
