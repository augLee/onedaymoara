package kr.haru.moawidgets;

import android.app.job.*;
import android.content.*;
import java.util.concurrent.*;

public final class SyncJob extends JobService {
    // 로그인, 로그아웃과 자동 갱신을 직렬화해 이전 계정의 응답이 나중에 표시되지 않게 한다.
    static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private Future<?> running;

    static void schedule(Context c) {
        c.getSystemService(JobScheduler.class).schedule(
            new JobInfo.Builder(1,new ComponentName(c,SyncJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setMinimumLatency(0)
                .build());
    }

    @Override public boolean onStartJob(JobParameters job) {
        running = IO.submit(() -> {
            try { Widgets.refresh(this); }
            finally { if (!Thread.currentThread().isInterrupted()) jobFinished(job,false); }
        });
        return true;
    }

    @Override public boolean onStopJob(JobParameters job) {
        if (running != null) running.cancel(true);
        return true;
    }
}
