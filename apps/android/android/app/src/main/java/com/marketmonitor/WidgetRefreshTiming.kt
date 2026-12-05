package com.marketmonitor

/** Refresh attempts have their own clock; quote source timestamps never drive it. */
object WidgetRefreshTiming {
    const val INTERVAL_MS = 15 * 60_000L
    const val LIVE_INTERVAL_MS = 60_000L
    fun deadline(saved: Long, now: Long, reset: Boolean): Long =
        if (reset || saved <= 0) now + INTERVAL_MS else saved

    fun label(deadline: Long, now: Long, status: String?, live: Boolean = false): String = when {
        status != null -> status
        deadline <= 0 -> "等待安排刷新"
        deadline <= now -> "等待系统刷新"
        live -> "${(deadline - now + 999) / 1000} 秒后刷新"
        else -> "约 ${(deadline - now + 59_999) / 60_000} 分钟后刷新"
    }

    // Update at the next visible minute change, then stop ticking at zero.
    fun nextTick(deadline: Long, now: Long): Long? {
        if (deadline <= now) return null
        return now + ((deadline - now - 1) % 60_000 + 1)
    }
}
