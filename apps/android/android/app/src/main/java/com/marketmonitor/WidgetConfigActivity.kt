package com.marketmonitor

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.widget.*

class WidgetConfigActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setResult(RESULT_CANCELED)
        val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
        if (id !in MarketWidgetProvider.ids(this)) { finish(); return }
        val body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(24, 40, 24, 24) }
        body.addView(TextView(this).apply { text = "桌面行情 · 选择标的"; textSize = 22f })
        body.addView(TextView(this).apply { text = "最多 6 项，顺序与应用列表一致。可拉高桌面组件显示更多行。"; setPadding(0, 16, 0, 16) })
        val selected = MarketWidgetProvider.selected(this, id).toMutableSet()
        val rows = MarketHomeStore.allRows(this)
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        rows.forEach { row ->
            val key = row.getString("id")
            list.addView(CheckBox(this).apply {
                text = row.getString("name"); isChecked = key in selected
                setOnCheckedChangeListener { button, checked ->
                    if (checked && selected.size >= 6) { button.isChecked = false; Toast.makeText(this@WidgetConfigActivity, "最多选择 6 个标的", Toast.LENGTH_SHORT).show() }
                    else if (checked) selected.add(key) else selected.remove(key)
                }
            })
        }
        if (rows.isEmpty()) list.addView(TextView(this).apply { text = "请先打开应用加载监控列表。" })
        body.addView(ScrollView(this).apply { addView(list) }, LinearLayout.LayoutParams(-1, 0, 1f))
        body.addView(Button(this).apply { text = "保存小组件"; setOnClickListener {
            if (selected.isEmpty()) { Toast.makeText(this@WidgetConfigActivity, "请至少选择一个标的", Toast.LENGTH_SHORT).show(); return@setOnClickListener }
            val ordered = rows.map { it.getString("id") }.filter { it in selected }
            if (!MarketHomeStore.prefs(this@WidgetConfigActivity).edit().putString("widget:$id", ordered.joinToString("|")).commit()) { Toast.makeText(this@WidgetConfigActivity, "保存失败，请重试", Toast.LENGTH_SHORT).show(); return@setOnClickListener }
            MarketWidgetProvider.update(this@WidgetConfigActivity, id)
            if (!WidgetLiveService.start(this@WidgetConfigActivity, refresh = true)) { MarketRefreshJob.schedule(this@WidgetConfigActivity); MarketRefreshJob.refresh(this@WidgetConfigActivity) }
            setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)); finish()
        } })
        setContentView(body)
        HomeUi.insets(body)
    }
}
