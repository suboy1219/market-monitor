package com.marketmonitor

import android.app.*
import android.app.job.JobScheduler
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.*

/** User-visible 60-second monitoring session, controlled from settings/notification. */
class WidgetLiveService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var task: MarketRefreshTask? = null
    private var lastLabel = ""
    private lateinit var liveNotification: Notification
    private val tick = object : Runnable {
        override fun run() {
            if (MarketWidgetProvider.ids(this@WidgetLiveService).isEmpty()) { stopSelf(); return }
            val prefs = MarketHomeStore.prefs(this@WidgetLiveService)
            if (task == null && System.currentTimeMillis() >= prefs.getLong("nextRefreshAt", 0)) refresh()
            val label = MarketWidgetProvider.countdownLabel(this@WidgetLiveService)
            if (label != lastLabel) { lastLabel = label; MarketWidgetProvider.updateCountdown(this@WidgetLiveService, label) }
            handler.postDelayed(this, 1000)
        }
    }
    override fun onCreate() {
        super.onCreate()
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel(CHANNEL, "桌面行情持续刷新", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val stop = PendingIntent.getService(this, 1, Intent(this, WidgetLiveService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL) else Notification.Builder(this)
        val notification = builder.setSmallIcon(R.drawable.ic_stat_market).setContentTitle("桌面行情 · 60 秒刷新")
            .setContentText("每轮结束后等待 60 秒 · 点击打开应用")
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
            .addAction(Notification.Action.Builder(null, "停止持续刷新", stop).build()).build()
        liveNotification = notification
        if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        else startForeground(NOTIFICATION, notification)
        running = true
        val scheduler = getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
        scheduler.cancel(MarketRefreshJob.PERIODIC); scheduler.cancel(MarketRefreshJob.MANUAL)
        MarketHomeStore.prefs(this).edit().remove("refreshStatus").putLong("nextRefreshAt", 0).apply()
        WidgetCountdown.schedule(this)
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == STOP) {
            MarketHomeStore.prefs(this).edit().putBoolean("widgetLiveEnabled", false).apply()
            stopSelf(); return START_NOT_STICKY
        }
        if (!enabled(this) || MarketWidgetProvider.ids(this).isEmpty()) { stopSelf(); return START_NOT_STICKY }
        // A session can start before the first notification permission answer.
        // Repost after returning from that prompt so its stop action is visible.
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIFICATION, liveNotification)
        if (intent?.action == REFRESH || task == null && MarketHomeStore.prefs(this).getLong("nextRefreshAt", 0) <= 0) refresh()
        handler.removeCallbacks(tick); handler.post(tick)
        return START_STICKY
    }
    private fun refresh() {
        if (task != null) return
        MarketHomeStore.prefs(this).edit().putString("refreshStatus", "更新中…").apply()
        MarketWidgetProvider.updateAll(this)
        android.util.Log.i("MarketHome", "60-second widget refresh started")
        task = MarketRefreshTask(this) {
            task = null
            MarketHomeStore.prefs(this).edit().remove("refreshStatus")
                .putLong("nextRefreshAt", System.currentTimeMillis() + WidgetRefreshTiming.LIVE_INTERVAL_MS).apply()
            MarketWidgetProvider.updateAll(this)
            android.util.Log.i("MarketHome", "60-second widget refresh finished")
        }
        task!!.start()
    }
    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        task?.close(); task = null; running = false
        MarketHomeStore.prefs(this).edit().remove("refreshStatus").apply()
        MarketRefreshJob.schedule(this, reset = true)
        MarketWidgetProvider.updateAll(this)
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
    override fun onBind(intent: Intent?) = null

    companion object {
        private const val CHANNEL = "market_widget_live_v1"
        private const val NOTIFICATION = 4104
        private const val REFRESH = "com.marketmonitor.LIVE_REFRESH"
        private const val STOP = "com.marketmonitor.LIVE_STOP"
        @Volatile var running = false
            private set
        fun enabled(context: Context) = MarketHomeStore.prefs(context).getBoolean("widgetLiveEnabled", true)
        // Called only from visible activities or explicit widget interaction.
        fun start(context: Context, refresh: Boolean = false): Boolean {
            if (!enabled(context) || MarketWidgetProvider.ids(context).isEmpty()) return false
            return try {
                val intent = Intent(context, WidgetLiveService::class.java)
                if (refresh) intent.action = REFRESH
                if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
                true
            } catch (_: IllegalStateException) { false } catch (_: SecurityException) { false }
        }
        fun stop(context: Context) { context.stopService(Intent(context, WidgetLiveService::class.java)) }
    }
}
