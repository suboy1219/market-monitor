package com.marketmonitor

import org.junit.Assert.*
import org.junit.Test

class WidgetRefreshTimingTest {
    private val now = 20_000_000L

    @Test fun liveCountdownUsesSecondsAndNeverShowsNegativeValues() {
        val due = now + WidgetRefreshTiming.LIVE_INTERVAL_MS
        assertEquals("60 秒后刷新", WidgetRefreshTiming.label(due, now, null, true))
        assertEquals("59 秒后刷新", WidgetRefreshTiming.label(due, now + 1000, null, true))
        assertEquals("1 秒后刷新", WidgetRefreshTiming.label(due, due - 1, null, true))
        assertEquals("等待系统刷新", WidgetRefreshTiming.label(due, due + 10_000, null, true))
        assertEquals("更新中…", WidgetRefreshTiming.label(due, now, "更新中…", true))
    }

    @Test fun attemptsResetScheduleButRepublishingOrOverdueJobsDoNotPostponeIt() {
        val due = WidgetRefreshTiming.deadline(0, now, false)
        assertEquals(now + 900_000, due)
        assertEquals(due, WidgetRefreshTiming.deadline(due, now + 60_000, false))
        assertEquals(due, WidgetRefreshTiming.deadline(due, due + 60_000, false))
        assertEquals(now + 960_000, WidgetRefreshTiming.deadline(due, now + 60_000, true))
    }

    @Test fun countdownRoundsUpAndTicksAtMinuteBoundaries() {
        val due = now + WidgetRefreshTiming.INTERVAL_MS
        assertEquals("约 15 分钟后刷新", WidgetRefreshTiming.label(due, now, null))
        assertEquals(now + 60_000, WidgetRefreshTiming.nextTick(due, now))
        assertEquals("约 14 分钟后刷新", WidgetRefreshTiming.label(due, now + 60_000, null))
        assertEquals(now + 60_000, WidgetRefreshTiming.nextTick(due, now + 10_000))
        assertEquals("约 1 分钟后刷新", WidgetRefreshTiming.label(due, due - 1, null))
        assertEquals(due, WidgetRefreshTiming.nextTick(due, due - 1))
    }

    @Test fun overdueOrMissingDeadlinesNeverProduceNegativeCountdownsOrBusyTicks() {
        assertEquals("等待系统刷新", WidgetRefreshTiming.label(now, now, null))
        assertEquals("等待系统刷新", WidgetRefreshTiming.label(now - 3_600_000, now, null))
        assertEquals("等待安排刷新", WidgetRefreshTiming.label(0, now, null))
        assertNull(WidgetRefreshTiming.nextTick(now, now))
        assertNull(WidgetRefreshTiming.nextTick(now - 1, now))
        assertNull(WidgetRefreshTiming.nextTick(0, now))
    }

    @Test fun queuedAndActiveAttemptsOverrideCountdown() {
        assertEquals("等待系统刷新", WidgetRefreshTiming.label(now + 60_000, now, "等待系统刷新"))
        assertEquals("更新中…", WidgetRefreshTiming.label(now - 1, now, "更新中…"))
        // Success and failure both start the next interval without touching quotes.
        val next = now + WidgetRefreshTiming.INTERVAL_MS
        assertEquals("约 15 分钟后刷新", WidgetRefreshTiming.label(next, now, null))
    }
}
