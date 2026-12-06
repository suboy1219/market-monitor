package com.marketmonitor

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.jstasks.HeadlessJsTaskContext

class MarketHomeModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "MarketHome"
    override fun getConstants(): Map<String, Any> = mapOf("appVersion" to BuildConfig.VERSION_NAME)
    @ReactMethod fun publish(kind: String, json: String, promise: Promise) {
        try {
            require(kind == "index" || kind == "stock")
            MarketHomeStore.publish(context, kind, json)
            promise.resolve(null)
        } catch (e: Exception) { promise.reject("HOME_SAVE", "桌面行情同步失败", e) }
    }
    @ReactMethod fun getRows(promise: Promise) { promise.resolve(MarketHomeStore.rowsJson(context).toString()) }
    @ReactMethod fun widgetLiveEnabled(promise: Promise) { promise.resolve(WidgetLiveService.enabled(context)) }
    @ReactMethod fun setWidgetLiveEnabled(enabled: Boolean, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            MarketHomeStore.prefs(context).edit().putBoolean("widgetLiveEnabled", enabled).apply()
            if (enabled) {
                if (WidgetLiveService.start(context, refresh = true)) promise.resolve(null)
                else promise.reject("WIDGET_LIVE", "请先添加桌面小组件，再开启持续刷新。")
            } else { WidgetLiveService.stop(context); promise.resolve(null) }
        }
    }
    // Android deadlines remain active even if background JS frame timers pause.
    @ReactMethod fun deadline(ms: Double, promise: Promise) {
        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ promise.reject("MARKET_TIMEOUT", "行情请求超时") }, ms.toLong().coerceIn(1000, 45000))
    }
    @ReactMethod fun pinWidget(promise: Promise) {
        val manager = AppWidgetManager.getInstance(context)
        if (Build.VERSION.SDK_INT < 26 || !manager.isRequestPinAppWidgetSupported) { promise.resolve(false); return }
        promise.resolve(manager.requestPinAppWidget(ComponentName(context, MarketWidgetProvider::class.java), null, null))
    }
    @ReactMethod fun openAlerts(id: String, name: String) {
        context.startActivity(Intent(context, PriceAlertActivity::class.java).putExtra("targetId", id).putExtra("targetName", name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    @ReactMethod fun getPriceAlerts(promise: Promise) {
        try {
            PriceAlerts.channel(context)
            promise.resolve(org.json.JSONObject().put("rules", PriceAlerts.rules(context)).put("allowed", PriceAlerts.allowed(context)).toString())
        } catch (e: Exception) { promise.reject("ALERT_READ", "价格提醒读取失败", e) }
    }
    @ReactMethod fun setPriceAlert(id: String, name: String, side: String, threshold: Double?, promise: Promise) {
        try {
            require(MarketHomeStore.allRows(context).any { it.getString("id") == id }) { "请等待行情同步后重试" }
            PriceAlerts.saveSide(context, id, name, side, threshold)
            promise.resolve(null)
        } catch (e: Exception) { promise.reject("ALERT_SAVE", e.message ?: "价格提醒保存失败", e) }
    }
    @ReactMethod fun evaluatePriceAlerts(promise: Promise) {
        try {
            PriceAlerts.evaluate(context, MarketHomeStore.allRows(context))
            MarketRefreshJob.refresh(context)
            promise.resolve(null)
        } catch (e: Exception) { promise.reject("ALERT_CHECK", "提醒已保存，行情检查失败，请刷新重试", e) }
    }
    @ReactMethod fun openPriceAlertNotifications(promise: Promise) {
        try {
            val intent = if (Build.VERSION.SDK_INT >= 26) Intent(android.provider.Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.packageName)
                .putExtra(android.provider.Settings.EXTRA_CHANNEL_ID, "market_price_alerts_v1")
            else Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:${context.packageName}"))
            context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            promise.resolve(null)
        } catch (e: Exception) { promise.reject("ALERT_SETTINGS", "无法打开通知设置", e) }
    }
}
class MarketHomePackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(MarketHomeModule(context), MarketHeadlessSupport(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

// RN 0.83's default package does not register its deprecated task completion
// module. Expose the AppRegistry contract so a completed job releases promptly.
class MarketHeadlessSupport(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "HeadlessJsTaskSupport"
    @ReactMethod fun notifyTaskFinished(id: Double) {
        UiThreadUtil.runOnUiThread {
            val tasks = HeadlessJsTaskContext.getInstance(context)
            if (tasks.isTaskRunning(id.toInt())) tasks.finishTask(id.toInt())
        }
    }
    @ReactMethod fun notifyTaskRetry(id: Double, promise: Promise) { promise.resolve(false) }
}
