package com.marketmonitor

import android.os.Build
import android.view.View
import android.view.WindowInsets

object HomeUi {
    fun insets(view: View) {
        val padding = (20 * view.resources.displayMetrics.density).toInt()
        view.setOnApplyWindowInsetsListener { v, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime())
                v.setPadding(padding + bars.left, padding + bars.top, padding + bars.right, padding + bars.bottom)
            } else {
                v.setPadding(padding + insets.systemWindowInsetLeft, padding + insets.systemWindowInsetTop, padding + insets.systemWindowInsetRight, padding + insets.systemWindowInsetBottom)
            }
            insets
        }
        view.requestApplyInsets()
    }
}
