package com.marketmonitor

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.widget.*

class PriceAlertActivity : Activity() {
    private lateinit var body: LinearLayout
    private fun label(text: String, size: Float = 15f) = TextView(this).apply { this.text = text; textSize = size; setPadding(0, 12, 0, 12) }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(24, 40, 24, 24) }
        setContentView(ScrollView(this).apply { isFillViewport = true; addView(body) })
        HomeUi.insets(body)
        val id = intent.getStringExtra("targetId").orEmpty()
        if (id.isEmpty()) showList() else edit(id, intent.getStringExtra("targetName").orEmpty())
    }
    private fun showList() {
        body.removeAllViews(); body.addView(label("价格提醒", 24f))
        body.addView(label("选择标的设置上限 / 下限；留空可关闭该方向。"))
        val all = MarketHomeStore.allRows(this)
        val rules = PriceAlerts.rules(this)
        if (all.isEmpty()) body.addView(label("请先打开应用加载标的。"))
        all.forEach { row ->
            val id = row.getString("id"); val rule = rules.optJSONObject(id)
            val conditions = listOfNotNull(rule?.optJSONObject("upper")?.let { "> ${it.getDouble("threshold")}" }, rule?.optJSONObject("lower")?.let { "< ${it.getDouble("threshold")}" }).joinToString(" / ")
            body.addView(Button(this).apply { text = row.getString("name") + if (conditions.isEmpty()) " · 未设置" else " · $conditions"; setOnClickListener { edit(id, row.getString("name")) } })
        }
        body.addView(Button(this).apply { text = "返回应用"; setOnClickListener { finish() } })
    }
    private fun edit(id: String, name: String) {
        val row = MarketHomeStore.allRows(this).find { it.getString("id") == id }
        if (row == null) { body.removeAllViews(); body.addView(label("标的尚未同步，请返回应用刷新后重试。")); return }
        body.removeAllViews(); body.addView(label("${row.getString("name")} · 价格提醒", 22f))
        body.addView(label("当前 ${MarketHomeStore.priceText(row)}\n按此标的原始计价单位比较，严格大于 / 小于。"))
        val rule = PriceAlerts.rules(this).optJSONObject(id)
        fun input(key: String, title: String): EditText {
            body.addView(label(title))
            return EditText(this).apply {
                hint = "留空关闭"; contentDescription = title
                inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED
                setText(rule?.optJSONObject(key)?.getDouble("threshold")?.toString().orEmpty())
                body.addView(this)
            }
        }
        val upper = input("upper", "高于价格（>）")
        val lower = input("lower", "低于价格（<）")
        val freshness = if (row.optLong("freshForMs", 900_000) > 900_000) "此项为日度数据，检查 36 小时内的源报价。" else "只检查 15 分钟内的源报价。"
        body.addView(label("新报价满足条件时提醒一次，回到条件外后可再次触发。$freshness 后台约每 15 分钟检查，系统省电可能延迟。"))
        body.addView(Button(this).apply { text = "保存价格提醒"; setOnClickListener {
            fun parse(input: EditText): Double? {
                val text = input.text.toString().trim(); if (text.isEmpty()) return null
                val value = text.toDoubleOrNull()
                if (value == null || !value.isFinite()) throw IllegalArgumentException("请输入有效数字")
                return value
            }
            try {
                val high = parse(upper); val low = parse(lower)
                PriceAlerts.save(this@PriceAlertActivity, id, row.getString("name"), high, low)
                Toast.makeText(this@PriceAlertActivity, if (high == null && low == null) "提醒已关闭" else "提醒已保存", Toast.LENGTH_SHORT).show()
                if (high != null || low != null) {
                    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 31)
                    else if (!PriceAlerts.allowed(this@PriceAlertActivity)) openNotificationSettings()
                    else PriceAlerts.evaluate(this@PriceAlertActivity, listOf(row))
                    MarketRefreshJob.refresh(this@PriceAlertActivity)
                }
                showList()
            } catch (e: Exception) { Toast.makeText(this@PriceAlertActivity, e.message ?: "保存失败，请重试", Toast.LENGTH_LONG).show() }
        } })
        body.addView(Button(this).apply { text = "返回提醒列表"; setOnClickListener { showList() } })
    }
    private fun openNotificationSettings() { startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)) }
    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == 31) {
            if (PriceAlerts.allowed(this)) PriceAlerts.evaluate(this, MarketHomeStore.allRows(this))
            else Toast.makeText(this, "提醒已保存，但通知未获允许。可在系统应用通知设置中开启。", Toast.LENGTH_LONG).show()
        }
    }
}
