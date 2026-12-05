package com.marketmonitor

import android.app.PendingIntent
import android.appwidget.*
import android.content.*
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.*

class MarketWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        MarketRefreshJob.schedule(context); ids.forEach { update(context, it) }; MarketRefreshJob.refresh(context)
    }
    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) { update(context, id) }
    override fun onEnabled(context: Context) { MarketRefreshJob.schedule(context) }
    override fun onDisabled(context: Context) { WidgetLiveService.stop(context); MarketRefreshJob.schedule(context); WidgetCountdown.schedule(context) }
    override fun onDeleted(context: Context, ids: IntArray) { ids.forEach { MarketHomeStore.prefs(context).edit().remove("widget:$it").apply() } }
    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == REFRESH && !WidgetLiveService.start(context, refresh = true)) MarketRefreshJob.refresh(context)
        if (intent.action == Intent.ACTION_TIME_CHANGED) MarketRefreshJob.schedule(context, reset = true)
        if (intent.action == WidgetCountdown.TICK || intent.action == Intent.ACTION_TIME_CHANGED || intent.action == Intent.ACTION_TIMEZONE_CHANGED) updateAll(context)
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            MarketHomeStore.prefs(context).edit().remove("refreshStatus").apply()
            MarketRefreshJob.schedule(context); updateAll(context)
        }
    }
    companion object {
        const val REFRESH = "com.marketmonitor.WIDGET_REFRESH"
        fun ids(context: Context) = AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, MarketWidgetProvider::class.java))
        fun updateAll(context: Context) { ids(context).forEach { update(context, it) }; WidgetCountdown.schedule(context) }
        fun countdownLabel(context: Context): String {
            val prefs = MarketHomeStore.prefs(context)
            return WidgetRefreshTiming.label(prefs.getLong("nextRefreshAt", 0), System.currentTimeMillis(), prefs.getString("refreshStatus", null), WidgetLiveService.running)
        }
        fun updateCountdown(context: Context, label: String) {
            val views = RemoteViews(context.packageName, R.layout.market_widget)
            views.setTextViewText(R.id.widget_countdown, label)
            val manager = AppWidgetManager.getInstance(context)
            ids(context).forEach { manager.partiallyUpdateAppWidget(it, views) }
        }
        fun selected(context: Context, id: Int): List<String> {
            val saved = MarketHomeStore.prefs(context).getString("widget:$id", null)
            return if (saved == null) MarketHomeStore.allRows(context).take(4).map { it.getString("id") } else saved.split('|').filter { it.isNotEmpty() }
        }
        private fun time(ts: Long): String {
            if (ts <= 0) return "暂无报价"
            val minutes = ((System.currentTimeMillis() - ts).coerceAtLeast(0) / 60_000)
            val age = when { minutes < 1 -> "刚刚"; minutes < 60 -> "${minutes}分钟前"; minutes < 1440 -> "${minutes / 60}小时前"; else -> "${minutes / 1440}天前" }
            return age
        }
        fun update(context: Context, id: Int) {
            val manager = AppWidgetManager.getInstance(context)
            val views = RemoteViews(context.packageName, R.layout.market_widget)
            val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            views.setOnClickPendingIntent(R.id.widget_title, open)
            val refresh = Intent(context, MarketWidgetProvider::class.java).setAction(REFRESH)
            views.setOnClickPendingIntent(R.id.widget_refresh, PendingIntent.getBroadcast(context, 0, refresh, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            val configure = Intent(context, WidgetConfigActivity::class.java).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).setData(Uri.parse("marketmonitor:widget/$id"))
            views.setOnClickPendingIntent(R.id.widget_config, PendingIntent.getActivity(context, id, configure, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            views.removeAllViews(R.id.widget_rows)
            val all = MarketHomeStore.allRows(context).associateBy { it.getString("id") }
            val selected = selected(context, id).mapNotNull { all[it] }
            val height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 260)
            val capacity = ((height - 104) / 50).coerceIn(1, 6)
            for (row in selected.take(capacity)) {
                val child = RemoteViews(context.packageName, R.layout.market_widget_row)
                val quote = row.optJSONObject("quote")
                val ts = quote?.optLong("ts") ?: 0
                val stale = ts > 0 && System.currentTimeMillis() - ts > maxOf(180_000L, row.optLong("everySec", 60) * 3_000)
                child.setTextViewText(R.id.widget_name, row.getString("name"))
                child.setTextViewText(R.id.widget_price, MarketHomeStore.priceText(row))
                child.setTextViewText(R.id.widget_change, row.optString("change"))
                val sourceLabel = if (row.optString("source").contains("日度参考")) " · 日度参考" else if (stale) " · 偏旧" else ""
                val exactTime = if (ts > 0) SimpleDateFormat("MM-dd HH:mm", Locale.getDefault()).format(Date(ts)) + " · " else ""
                child.setTextViewText(R.id.widget_time, exactTime + time(ts) + sourceLabel)
                child.setTextColor(R.id.widget_change, Color.parseColor(when (row.optString("tone")) { "up" -> "#f47979"; "down" -> "#6ed5af"; else -> "#91a4b7" }))
                child.setOnClickPendingIntent(R.id.widget_row, open)
                views.addView(R.id.widget_rows, child)
            }
            views.setTextViewText(R.id.widget_countdown, countdownLabel(context))
            views.setTextViewText(R.id.widget_status, when {
                selected.isEmpty() -> "点“配置”选择标的，或打开应用添加"
                selected.size > capacity -> "另 ${selected.size - capacity} 项 · 拉高组件查看更多"
                else -> if (WidgetLiveService.running) "60秒持续刷新 · 常驻通知中可停止" else "省电检查约15分钟 · 点刷新恢复持续监控"
            })
            manager.updateAppWidget(id, views)
        }
    }
}
