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
    @ReactMethod fun publish(kind: String, json: String, promise: Promise) {
        try {
            require(kind == "index" || kind == "stock")
            MarketHomeStore.publish(context, kind, json)
            promise.resolve(null)
        } catch (e: Exception) { promise.reject("HOME_SAVE", "桌面行情同步失败", e) }
    }
    @ReactMethod fun getRows(promise: Promise) { promise.resolve(MarketHomeStore.rowsJson(context).toString()) }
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
