package com.marketmonitor

import android.Manifest
import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONObject

data class AlertDecision(val triggered: Boolean, val matched: Boolean, val evaluatedTs: Long)
object PriceRule {
    fun check(price: Double, ts: Long, now: Long, threshold: Double, above: Boolean, wasMatched: Boolean, lastTs: Long, maxAgeMs: Long = 15 * 60_000): AlertDecision {
        if (!price.isFinite() || !threshold.isFinite() || ts <= lastTs || ts > now + 60_000 || now - ts > maxAgeMs)
            return AlertDecision(false, wasMatched, lastTs)
        val matched = if (above) price > threshold else price < threshold
        return AlertDecision(matched && !wasMatched, matched, ts)
    }
}
object PriceAlerts {
    private const val CHANNEL = "market_price_alerts_v1"
    fun rules(context: Context): JSONObject = try { JSONObject(MarketHomeStore.prefs(context).getString("alerts", "{}") ?: "{}") } catch (_: Exception) { JSONObject() }
    fun enabled(context: Context) = rules(context).length() > 0
    fun channel(context: Context) {
        if (Build.VERSION.SDK_INT >= 26) (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(
            NotificationChannel(CHANNEL, "价格提醒", NotificationManager.IMPORTANCE_HIGH).apply { description = "标的价格高于或低于设置值时提醒"; enableVibration(true) })
    }
    fun allowed(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        return manager.areNotificationsEnabled() && (Build.VERSION.SDK_INT < 26 || manager.getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE)
    }
    @Synchronized fun saveSide(context: Context, id: String, name: String, side: String, threshold: Double?) {
        require(side == "upper" || side == "lower")
        require(threshold == null || threshold.isFinite())
        val prior = rules(context).optJSONObject(id)
        fun existing(key: String): Double? = prior?.optJSONObject(key)?.getDouble("threshold")
        save(context, id, name, if (side == "upper") threshold else existing("upper"), if (side == "lower") threshold else existing("lower"))
    }
    @Synchronized fun save(context: Context, id: String, name: String, upper: Double?, lower: Double?) {
        val all = rules(context)
        if (upper == null && lower == null) all.remove(id)
        else {
            val prior = all.optJSONObject(id)
            val rule = JSONObject().put("name", name)
            for ((key, value) in listOf("upper" to upper, "lower" to lower)) if (value != null) {
                val old = prior?.optJSONObject(key)
                rule.put(key, if (old != null && old.optDouble("threshold") == value) old else JSONObject().put("threshold", value).put("matched", false).put("ts", 0))
            }
            all.put(id, rule)
        }
        check(MarketHomeStore.prefs(context).edit().putString("alerts", all.toString()).commit())
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (upper == null) manager.cancel("$id:upper", 1)
        if (lower == null) manager.cancel("$id:lower", 1)
        channel(context)
        MarketRefreshJob.schedule(context)
    }
    @Synchronized fun removeMissing(context: Context, prefix: String, ids: Set<String>) {
        val all = rules(context)
        all.keys().asSequence().toList().filter { it.startsWith(prefix) && it !in ids }.forEach { all.remove(it) }
        check(MarketHomeStore.prefs(context).edit().putString("alerts", all.toString()).commit())
    }
    @Synchronized fun evaluate(context: Context, rows: List<JSONObject>) {
        channel(context)
        if (!allowed(context)) return
        val all = rules(context)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        for (row in rows) {
            val id = row.getString("id")
            val rule = all.optJSONObject(id) ?: continue
            val quote = row.optJSONObject("quote") ?: continue
            for (key in listOf("upper", "lower")) {
                val side = rule.optJSONObject(key) ?: continue
                val threshold = side.getDouble("threshold")
                val decision = PriceRule.check(quote.optDouble("last"), quote.optLong("ts"), System.currentTimeMillis(), threshold, key == "upper", side.optBoolean("matched"), side.optLong("ts"), row.optLong("freshForMs", 900_000))
                if (decision.triggered) {
                    val intent = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
                    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, CHANNEL) else Notification.Builder(context)
                    val condition = if (key == "upper") ">" else "<"
                    val sourceTime = java.text.SimpleDateFormat("MM-dd HH:mm", java.util.Locale.getDefault()).format(java.util.Date(quote.optLong("ts")))
                    val message = "${MarketHomeStore.priceText(row)}，$condition $threshold · 源时间 $sourceTime"
                    val notification = builder.setSmallIcon(R.drawable.ic_stat_market).setContentTitle("${row.getString("name")} 价格提醒").setContentText(message)
                        .setStyle(Notification.BigTextStyle().bigText(message)).setContentIntent(intent).setAutoCancel(true).setWhen(quote.optLong("ts"))
                        .setShowWhen(true).setDefaults(Notification.DEFAULT_ALL).setPriority(Notification.PRIORITY_HIGH).setCategory(Notification.CATEGORY_STATUS).build()
                    try { manager.notify("$id:$key", 1, notification) } catch (_: SecurityException) { continue }
                }
                side.put("matched", decision.matched).put("ts", decision.evaluatedTs)
            }
        }
        check(MarketHomeStore.prefs(context).edit().putString("alerts", all.toString()).commit())
    }
}
