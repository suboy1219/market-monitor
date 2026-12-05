package com.marketmonitor

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {
  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode == 4104 && grantResults.firstOrNull() == android.content.pm.PackageManager.PERMISSION_GRANTED) WidgetLiveService.start(this)
  }
  override fun onResume() {
    super.onResume()
    if (WidgetLiveService.enabled(this) && MarketWidgetProvider.ids(this).isNotEmpty()) {
      if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED &&
          !MarketHomeStore.prefs(this).getBoolean("widgetNotificationAsked", false)) {
        MarketHomeStore.prefs(this).edit().putBoolean("widgetNotificationAsked", true).apply()
        requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 4104)
      }
      WidgetLiveService.start(this)
    }
  }
  override fun getMainComponentName(): String = "MarketMonitor"
  override fun createReactActivityDelegate(): ReactActivityDelegate =
    DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
