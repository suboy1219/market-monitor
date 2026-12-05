package com.marketmonitor

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.*

/** Shared bounded Headless JS lifetime for scheduled and foreground refreshes. */
class MarketRefreshTask(context: Context, private val completed: () -> Unit) : HeadlessJsTaskEventListener {
    private val host = (context.applicationContext as MainApplication).reactHost
    private val handler = Handler(Looper.getMainLooper())
    private var listener: ReactInstanceEventListener? = null
    private var tasks: HeadlessJsTaskContext? = null
    private var id = -1
    private var closed = false
    private val timeout = Runnable { finish() }

    fun start() {
        handler.postDelayed(timeout, 55_000)
        try {
            val existing = host.currentReactContext
            if (existing != null) startTask(existing) else {
                listener = object : ReactInstanceEventListener {
                    override fun onReactContextInitialized(context: ReactContext) {
                        listener?.let { host.removeReactInstanceEventListener(it) }; listener = null
                        if (!closed) startTask(context)
                    }
                }
                host.addReactInstanceEventListener(listener!!)
                host.start()
            }
        } catch (_: Exception) { finish() }
    }
    private fun startTask(context: ReactContext) {
        val taskContext = HeadlessJsTaskContext.getInstance(context)
        tasks = taskContext
        taskContext.addTaskEventListener(this)
        id = taskContext.startTask(HeadlessJsTaskConfig("MarketHomeRefresh", Arguments.createMap(), 45_000, true))
    }
    private fun finish() { if (!closed) { close(); completed() } }
    fun close() {
        closed = true
        handler.removeCallbacks(timeout)
        listener?.let { host.removeReactInstanceEventListener(it) }; listener = null
        tasks?.let { it.removeTaskEventListener(this); if (id >= 0 && it.isTaskRunning(id)) it.finishTask(id) }
        tasks = null
    }
    override fun onHeadlessJsTaskStart(taskId: Int) {}
    override fun onHeadlessJsTaskFinish(taskId: Int) { if (taskId == id) finish() }
}
