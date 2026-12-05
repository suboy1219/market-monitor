package com.marketmonitor

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object MarketHomeStore {
    fun priceText(row: JSONObject): String = (row.optString("price") + if (row.optString("unit") == "%") "" else " " + row.optString("unit")).trim()
    fun prefs(context: Context) = context.getSharedPreferences("market_home_v1", Context.MODE_PRIVATE)
    fun rows(context: Context, kind: String): JSONArray = try { JSONArray(prefs(context).getString(kind, "[]")) } catch (_: Exception) { JSONArray() }
    fun rowsJson(context: Context) = JSONObject().put("index", rows(context, "index")).put("stock", rows(context, "stock"))
    fun allRows(context: Context): List<JSONObject> = listOf("index", "stock").flatMap { kind ->
        val rows = rows(context, kind); (0 until rows.length()).map { rows.getJSONObject(it) }
    }
    @Synchronized fun publish(context: Context, kind: String, json: String) {
        val incoming = JSONArray(json)
        val previous = rows(context, kind)
        val old = (0 until previous.length()).associate { previous.getJSONObject(it).getString("id") to previous.getJSONObject(it) }
        val next = JSONArray()
        for (i in 0 until incoming.length()) {
            val row = incoming.getJSONObject(i)
            val prior = old[row.getString("id")]
            if ((prior?.optJSONObject("quote")?.optDouble("ts", 0.0) ?: 0.0) > (row.optJSONObject("quote")?.optDouble("ts", 0.0) ?: 0.0)) {
                // Foreground cache restoration must not undo a newer background quote.
                next.put(JSONObject(prior.toString()).put("name", row.getString("name")))
            } else next.put(row)
        }
        check(prefs(context).edit().putString(kind, next.toString()).commit())
        val ids = (0 until next.length()).map { next.getJSONObject(it).getString("id") }.toSet()
        PriceAlerts.removeMissing(context, "$kind:", ids)
        PriceAlerts.evaluate(context, (0 until next.length()).map { next.getJSONObject(it) })
        MarketRefreshJob.schedule(context)
        MarketWidgetProvider.updateAll(context)
    }
}
