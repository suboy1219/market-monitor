package com.marketmonitor

import android.app.job.*
import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.Build
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.*

/** JobScheduler owns the wake lock and background lifetime; no permanent service. */
class MarketRefreshJob : JobService(), HeadlessJsTaskEventListener {
    private var params: JobParameters? = null
    private var taskContext: HeadlessJsTaskContext? = null
    private var taskId = -1
    private var listener: ReactInstanceEventListener? = null
    private val handler = Handler(Looper.getMainLooper())
    private val timeout = Runnable { finish(false) }
    override fun onStartJob(p: JobParameters): Boolean {
        android.util.Log.i("MarketHome", "Job started: ${p.jobId}")
        if (params != null) return false
        params = p
        MarketHomeStore.prefs(this).edit().putString("refreshStatus", "更新中…").apply()
        MarketWidgetProvider.updateAll(this)
        handler.postDelayed(timeout, 55_000)
        val host = (application as MainApplication).reactHost
        val existing = host.currentReactContext
        if (existing != null) start(existing) else {
            listener = object : ReactInstanceEventListener {
                override fun onReactContextInitialized(context: ReactContext) {
                    listener?.let { host.removeReactInstanceEventListener(it) }; listener = null
                    if (params != null) start(context)
                }
            }
            host.addReactInstanceEventListener(listener!!)
            host.start()
        }
        return true
    }
    private fun start(context: ReactContext) {
        taskContext = HeadlessJsTaskContext.getInstance(context)
        taskContext!!.addTaskEventListener(this)
        taskId = taskContext!!.startTask(HeadlessJsTaskConfig("MarketHomeRefresh", Arguments.createMap(), 45_000, true))
    }
    private fun cleanup() {
        handler.removeCallbacks(timeout)
        listener?.let { (application as MainApplication).reactHost.removeReactInstanceEventListener(it) }; listener = null
        taskContext?.removeTaskEventListener(this); taskContext = null
        MarketHomeStore.prefs(this).edit().remove("refreshStatus").apply()
        MarketWidgetProvider.updateAll(this)
    }
    private fun finish(reschedule: Boolean) { val p = params ?: return; params = null; cleanup(); jobFinished(p, reschedule) }
    override fun onStopJob(p: JobParameters): Boolean { params = null; cleanup(); return false }
    override fun onHeadlessJsTaskStart(taskId: Int) {}
    override fun onHeadlessJsTaskFinish(taskId: Int) { android.util.Log.i("MarketHome", "Headless task finished: $taskId"); if (taskId == this.taskId) finish(false) }
    companion object {
        const val PERIODIC = 4101
        const val MANUAL = 4102
        fun schedule(context: Context) {
            val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
            if (MarketWidgetProvider.ids(context).isEmpty() && !PriceAlerts.enabled(context)) { scheduler.cancel(PERIODIC); return }
            if (scheduler.getPendingJob(PERIODIC) == null) scheduler.schedule(JobInfo.Builder(PERIODIC, ComponentName(context, MarketRefreshJob::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15 * 60_000L).setPersisted(true).build())
        }
        fun refresh(context: Context) {
            val prefs = MarketHomeStore.prefs(context)
            val now = System.currentTimeMillis()
            if (now - prefs.getLong("lastRequest", 0) < 15_000) return
            prefs.edit().putLong("lastRequest", now).apply()
            val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
            val component = ComponentName(context, MarketRefreshJob::class.java)
            if (Build.VERSION.SDK_INT >= 31 && scheduler.schedule(JobInfo.Builder(MANUAL, component).setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS) return
            scheduler.schedule(JobInfo.Builder(MANUAL, component).setOverrideDeadline(60_000).build())
        }
    }
}
