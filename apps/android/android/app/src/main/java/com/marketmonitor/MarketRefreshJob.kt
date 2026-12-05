package com.marketmonitor

import android.app.job.*
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.PersistableBundle

/** JobScheduler owns the wake lock and background lifetime; no permanent service. */
class MarketRefreshJob : JobService() {
    private var params: JobParameters? = null
    private var task: MarketRefreshTask? = null
    override fun onStartJob(p: JobParameters): Boolean {
        android.util.Log.i("MarketHome", "Job started: ${p.jobId}")
        if (params != null || WidgetLiveService.running) return false
        params = p
        active = true
        if (p.jobId == MANUAL) (getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler).cancel(PERIODIC)
        MarketHomeStore.prefs(this).edit().putString("refreshStatus", "更新中…").apply()
        MarketWidgetProvider.updateAll(this)
        task = MarketRefreshTask(this) { finish(false) }
        task!!.start()
        return true
    }
    private fun cleanup() {
        task?.close(); task = null
        if (!WidgetLiveService.running) MarketHomeStore.prefs(this).edit().remove("refreshStatus").apply()
        MarketWidgetProvider.updateAll(this)
    }
    private fun finish(reschedule: Boolean) {
        val p = params ?: return
        params = null; active = false
        jobFinished(p, reschedule)
        schedule(this, reset = true); cleanup()
    }
    override fun onStopJob(p: JobParameters): Boolean {
        if (params?.jobId != p.jobId) return false
        params = null; active = false
        schedule(this, reset = true); cleanup()
        return false
    }
    companion object {
        const val PERIODIC = 4101
        const val MANUAL = 4102
        @Volatile private var active = false
        @Synchronized fun schedule(context: Context, reset: Boolean = false) {
            val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
            val prefs = MarketHomeStore.prefs(context)
            if (WidgetLiveService.running) { scheduler.cancel(PERIODIC); return }
            if (!active && scheduler.getPendingJob(MANUAL) == null) prefs.edit().remove("refreshStatus").apply()
            if (MarketWidgetProvider.ids(context).isEmpty() && !PriceAlerts.enabled(context)) {
                scheduler.cancel(PERIODIC)
                prefs.edit().remove("nextRefreshAt").apply()
                WidgetCountdown.schedule(context)
                return
            }
            if (active) return
            val pending = scheduler.getPendingJob(PERIODIC)
            if (!reset && pending != null && !pending.isPeriodic) {
                prefs.edit().putLong("nextRefreshAt", pending.extras.getLong("nextRefreshAt")).apply()
                WidgetCountdown.schedule(context)
                return
            }
            val now = System.currentTimeMillis()
            val saved = prefs.getLong("nextRefreshAt", 0)
            val next = WidgetRefreshTiming.deadline(saved, now, reset)
            // A one-shot deadline matches the countdown, including after a manual attempt.
            // Retain JobScheduler's network, power and quota constraints.
            val result = scheduler.schedule(JobInfo.Builder(PERIODIC, ComponentName(context, MarketRefreshJob::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency((next - now).coerceAtLeast(0))
                .setExtras(PersistableBundle().apply { putLong("nextRefreshAt", next) }).setPersisted(true).build())
            if (result == JobScheduler.RESULT_SUCCESS) prefs.edit().putLong("nextRefreshAt", next).apply()
            else prefs.edit().remove("nextRefreshAt").apply()
            WidgetCountdown.schedule(context)
        }
        fun refresh(context: Context) {
            if (WidgetLiveService.running) { WidgetLiveService.start(context, refresh = true); return }
            if (active) return
            val prefs = MarketHomeStore.prefs(context)
            val now = System.currentTimeMillis()
            if (now - prefs.getLong("lastRequest", 0) in 0 until 15_000) return
            prefs.edit().putLong("lastRequest", now).apply()
            val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
            val component = ComponentName(context, MarketRefreshJob::class.java)
            val expedited = Build.VERSION.SDK_INT >= 31 && scheduler.schedule(JobInfo.Builder(MANUAL, component).setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS
            if (expedited || scheduler.schedule(JobInfo.Builder(MANUAL, component).setOverrideDeadline(60_000).build()) == JobScheduler.RESULT_SUCCESS) {
                if (!active) prefs.edit().putString("refreshStatus", "等待系统刷新").apply()
                MarketWidgetProvider.updateAll(context)
            }
        }
    }
}
