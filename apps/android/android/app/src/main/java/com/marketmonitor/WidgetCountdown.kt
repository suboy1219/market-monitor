package com.marketmonitor

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.SystemClock

/** Best-effort UI ticks only: never wake the phone or request exact-alarm access. */
object WidgetCountdown {
    const val TICK = "com.marketmonitor.WIDGET_COUNTDOWN"
    private fun alarm(context: Context) = PendingIntent.getBroadcast(context, 4103,
        Intent(context, MarketWidgetProvider::class.java).setAction(TICK),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    fun schedule(context: Context) {
        val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val operation = alarm(context)
        manager.cancel(operation)
        if (WidgetLiveService.running) return
        if (MarketWidgetProvider.ids(context).isEmpty()) return
        val prefs = MarketHomeStore.prefs(context)
        if (prefs.getString("refreshStatus", null) != null) return
        val now = System.currentTimeMillis()
        val next = WidgetRefreshTiming.nextTick(prefs.getLong("nextRefreshAt", 0), now) ?: return
        manager.set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + next - now, operation)
    }
}
