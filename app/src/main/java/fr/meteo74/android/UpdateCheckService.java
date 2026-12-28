package fr.meteo74.android;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONObject;

/** The activity and the periodic job share one background metadata request. */
public final class UpdateCheckService extends JobService {
    private static final int JOB_ID=7401;
    private static final long PERIOD=2*60*60*1000L;
    static final long FOREGROUND_INTERVAL=15*60*1000L;
    // Accessed only from main-thread lifecycle callbacks, including job completion.
    private static long lastCheck=-FOREGROUND_INTERVAL;
    private static int manualSequence;
    private static UpdateFeed running;
    private UpdateFeed jobFeed;

    static void schedule(Context context){
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        if(scheduler==null)return;
        try {
            JobInfo previous=scheduler.getPendingJob(JOB_ID);
            if(previous!=null&&previous.getIntervalMillis()==PERIOD)return;
            scheduler.schedule(new JobInfo.Builder(JOB_ID,new ComponentName(context,UpdateCheckService.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(PERIOD)
                .setPersisted(true)
                .build());
        }catch(IllegalStateException|SecurityException ignored){
            // Opening the app keeps working if this device restricts background jobs.
        }
    }

    static void foreground(Context context){
        start(context.getApplicationContext(),null);
    }

    static void manualCheckStarted(){
        // A notification tap can also resume the activity. Prefer the dialog's result
        // over both that automatic request and any older response in flight.
        manualSequence++;
        lastCheck=SystemClock.elapsedRealtime();
    }

    private static UpdateFeed start(Context context,Runnable finished){
        if(running!=null||SystemClock.elapsedRealtime()-lastCheck<FOREGROUND_INTERVAL)return null;
        int sequence=manualSequence;
        UpdateFeed feed=new UpdateFeed();
        running=feed;
        Handler main=new Handler(Looper.getMainLooper());
        new Thread(()->{
            JSONObject release=null;
            try {
                release=feed.latest(context.getPackageName());
            }catch(Exception ignored){
                // No connectivity, invalid manifest or temporary server failure.
            }
            JSONObject result=release;
            main.post(()->{
                if(running!=feed)return;
                running=null;
                if(result!=null&&sequence==manualSequence){
                    lastCheck=SystemClock.elapsedRealtime();
                    UpdateAlerts.record(context,result,false);
                }
                if(finished!=null)finished.run();
            });
        },"Meteo74-version").start();
        return feed;
    }

    @Override public boolean onStartJob(JobParameters params){
        jobFeed=start(getApplicationContext(),()->{
            jobFeed=null;
            jobFinished(params,false);
        });
        return jobFeed!=null;
    }

    @Override public boolean onStopJob(JobParameters params){
        if(jobFeed!=null && jobFeed==running){
            running=null;
            UpdateFeed interrupted=jobFeed;
            jobFeed=null;
            new Thread(interrupted::cancel,"Meteo74-stop").start();
        }
        return false;
    }
}
