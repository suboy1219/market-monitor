package com.marketmonitor

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.ReactHost
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {
  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(applicationContext, PackageList(this).packages.apply { add(MarketHomePackage()) })
  }
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    // Catch up a deferred display tick when unlocking, while this process exists.
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) { MarketWidgetProvider.updateAll(context) }
    }
    val filter = IntentFilter(Intent.ACTION_USER_PRESENT)
    if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    else registerReceiver(receiver, filter)
  }
}
