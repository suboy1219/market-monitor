# HarmonyOS NEXT 接入

本目录是原生 ArkTS / ArkUI / Stage 工程的第一阶段实现。最低兼容及当前目标 SDK 为 HarmonyOS 5.0.0（API 12），Hvigor 模型版本为 5.0.0。2026-12-01 已使用 DevEco Studio 26.0.1.450 完成原生编译，并在 USB 连接的 HUAWEI MatePad Mini（API 26）上安装、启动调试版；尚未发布。API 12 的实际设备兼容性仍需另行验收，上架前也需检查目标 SDK 要求。

## 当前范围

- 指数首页复用完整 18 项目录，默认 12 项；设置内添加/移除，支持保存空列表。
- Pad 横屏且应用可用宽度至少 840vp 时自动显示左右两栏：左指数、右个股，两栏独立滚动。竖屏及较窄分屏/悬浮窗切换为“指数 / 个股”标签；调整窗口时保持组件、管理状态和输入内容。
- 个股自选复用共享美股/港股代码规范和行情解析器，仅推荐美股七姐妹：AAPL、MSFT、NVDA、TSLA、AMZN、GOOGL、META；支持输入代码、添加/移除、最多 20 只。初始为空，独立保存自选与最近报价，USD/HKD 各用原币种。使用公开 HTTPS 源，无演示报价或电脑服务依赖。
- 原生 HTTP 直连公开 HTTPS 源，复用共享解析器和身份、单位校验；不依赖开发电脑服务。
- 共享来源按标的独立回退：指数已有腾讯/新浪与 Yahoo 备用，个股先腾讯验证股票身份及常规报价，美股盘前/盘后再批量查询新浪延长时段报价；这条链路不依赖 Yahoo 或 VPN，只有腾讯缺失的个股才查询 Yahoo 备用。新浪不可用时保留常规报价并提示，不为每只股票追加海外请求。比特币使用 CoinGecko、CoinLore、Bitstamp、CoinPaprika、Coinbase、Bitfinex 六个 BTC/USD 来源；USDT/USDC 分别使用 CoinGecko 自身 CNY 报价及两个日度镜像。进程内首次请求并行比较全部候选，记录最近 8 次有效成功率、平滑响应耗时和连续失败次数；正常刷新只查询本标的优选来源，失败后备用源竞速，首个有效结果返回后不等慢源，每 15 分钟重新全量探测。BTC 快照超过 3 分钟不计为成功；稳定币实时价格优先于日度参考价，日度发布允许落后一个 UTC 日期并始终显示原始日期。六个来源与日度镜像均无有效结果时保留最近可用源时间，由客户端继续保护较新缓存，不能将旧报价或客户端收到时间伪装成更新。Coinbase/Bitfinex 没有对应涨跌字段时留空，不拼接其他来源。[Bitstamp 字段说明](https://www.bitstamp.net/api/)、[CoinPaprika 字段说明](https://coinpaprika.com/api)、[Coinbase 字段说明](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-ticker)、[Bitfinex 字段说明](https://docs.bitfinex.com/reference/rest-public-trades)。
- 手动刷新、每轮请求结束后 60 秒前台刷新、返回前台刷新；指数和个股分别显示逐秒倒计时，请求时显示“更新中…”，手动刷新及失败后均重新计时。拖动到期显示“松手后刷新”，空列表显示添加提示；退到后台取消请求并停止定时器，不开展后台轮询。
- 应用窗口在前台时保持屏幕常亮，便于持续查看行情；退到后台后恢复系统自动熄屏规则。使用原生窗口常亮设置，不修改系统熄屏时间。
- 个股显示当前「盘前 / 盘中 / 盘后 / 夜盘 / 休市」时段参考，港股另含午休和收市竞价；价格独立标记「盘前报价 / 盘后报价 / 常规时段报价」，保留各自源时间；盘前/盘后涨跌以最近常规收盘价为基准。新浪延长时段成交时间精确到分钟，校验纽约夏令时、股票身份及常规收盘记录后才采用，不使用响应时间刷新旧报价。目前未接入夜盘价格，夜盘时仍展示最近可用报价的实际时段。时段每分钟按交易所当地时间重算，纽约自动适配夏令时，不依赖请求成功。参考已核对的美股 2026–2028、港股 2026–2027 交易日历，包含周末、节假日、半日市；超出日历范围显示「时段待确认」。夜盘参考 Nasdaq / NYSE Arca 自 2026-12-06 起的 21:00–04:00 ET 安排，不代表个股正在成交，也不包含临时停牌。港股竞价按最晚结束时间 16:10（半日市 12:10）估算。依据：[NYSE 日历与时段](https://www.nyse.com/trade/hours-calendars)、[Nasdaq 夜盘公告](https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-46)、[港交所交易时段](https://www.hkex.com.hk/Services/Trading-hours-and-Severe-Weather-Arrangements/Trading-Hours/Securities-Market?sc_lang=en)、[港股 2026 日历](https://www.hkex.com.hk/-/media/HKEX-Market/Services/Circulars-and-Notices/Participant-and-Members-Circulars/SEHK/2025/ce_SEHK_CT_075_2025.pdf)、[港股 2027 日历](https://www.hkex.com.hk/-/media/HKEX-Market/Services/Circulars-and-Notices/Participant-and-Members-Circulars/SEHK/2026/ce_SEHK_CT_077_2026.pdf)。
- Preferences 保存选择和最近报价；源日期/时间按 UTC+8 展示，偏旧报价和日度参考价明确标记。失败及较旧响应保留已有报价与源时间。
- 本地读取失败时保留原记录并显示重试；本地保存成功后才提交选择变更。
- 指数和个股列表支持长按卡片拖动排序，松手保存，重启后恢复；两栏分别排序，拖到列表边缘由原生列表自动滚动。刷新期间仍可排序，按住卡片显示高亮；触摸期间冻结行展示，避免报价返回时打断手势。刷新和排序通过写入队列，分别基于最新已保存状态提交，失败不提交该次变更，也不阻断后续保存。旧指数选择迁移为独立顺序字段，后续刷新、添加和移除保留自定义排列，报价与源时间不因排序改变。
- 常规监控页每栏仅保留标题操作栏和状态行，倒计时与排序提示同排，自选数量放在标题旁；双栏行情列表起点对齐。打开任一栏「添加 / 管理」后展开共享的「亮色 / 暗色」切换，同时更新指数、个股、管理列表与原生控件；默认亮色，独立保存主题选择，重启恢复。保存失败保留当前主题并提示重试。


后续接入历史走势图，再分别实现鸿蒙桌面卡片和通知。Android 小组件、JobScheduler、Headless JS 和签名配置不适用于本工程；这些能力需要单独适配和设备验收。

## 共享逻辑边界

`src/market.ts` 是普通 TypeScript 边界层，调用 `packages/core` 与 `packages/public-market`。`scripts/prepare-harmony.cjs` 将其打成不依赖 Node 模块的 ES2020 JS 模块，并复制同次 TypeScript 生成的声明至 `entry/src/main/ets/generated/`；生成物不提交 Git。ArkTS 只引用明确的展示模型、字符串和网络回调，避免将共享核心的动态 TypeScript 直接改写成 ArkTS。

`PublicHttp.ets` 为每个请求创建独立 HTTP 实例，通过共享来源校验，只发公开源 GET 请求，保留新浪 Referer，按 GB18030 解码腾讯/新浪文本，其余使用 UTF-8。每请求上限 8 秒，每轮 18 秒；单轮截止时取消未完成请求，共享采集器仍可返回已经成功的部分数据。无有效数据则报错。销毁 HTTP 实例释放资源，后台取消后不会启动排队的备用源。

本阶段没有 API 密钥、交易接口、账号或跨设备同步。Android 已有配置不会自动迁移到鸿蒙。

2026-12-07 时段与常亮验收：`npm run check`、151 项单元测试和 DevEco 原生签名编译通过。核对全部 14 个源码及资源文件与签名工程一致后，覆盖安装至同一 MatePad，保留 NVDA/TSLA/SPCX 自选、顺序和暗色主题。真机显示「盘前 · 时段参考」，报价独立显示「常规时段报价」及原始源时间；不提供延长时段价格。通过原生电源诊断确认前台应用窗口的 SCREEN 锁有效，切到桌面后释放、返回后重新取得。20:17:16 返回前台后无触屏闲置至 20:22:51，超过原有 300000ms 熄屏时间仍为 AWAKE、应用画面正常，最后交互与熄屏记录未变；未更改系统熄屏时间。记录和截图位于 Git 忽略的 `output/harmony-validation/session-*`。日历边界、夏令时、夜盘跨日、节假日、半日市、未知年份、缓存时间保留和窗口生命周期失败处理由回归测试覆盖；其余真实交易时段的设备现场验收尚未逐一完成。

## 本机准备

1. 从[华为官方开发工具页面](https://developer.huawei.com/consumer/cn/deveco-studio/)安装 DevEco Studio，并安装支持本工程的 HarmonyOS SDK、模拟器与设备工具。
2. 在仓库根目录运行 `npm.cmd install`（已有依赖时跳过），再运行：

   ```powershell
   npm.cmd run prepare:harmony
   npm.cmd run check:harmony
   ```

3. 用 DevEco Studio 打开 `apps/harmony`，同步工程。共享包修改后重新执行 `prepare:harmony`，避免使用旧生成物。
4. 在模拟器或已授权 USB 调试的设备上原生编译和运行。这里的 Node 静态检查无法替代该步骤；本次直接使用真机，没有创建模拟器。
5. 真机运行使用自己的华为开发者身份和设备授权。本次通过官方 DevEco CLI 登录和自动调试签名；在 Git 忽略的 `output/harmony-device` 副本中生成签名配置、构建和安装。`apps/harmony/build-profile.json5` 保持空签名配置；证书、私钥、密码和签名配置不得复制回源码工程或提交 Git。不要复用 Android 签名。

本机 DevEco Studio 位于 `D:\tools\DevEcoStudio`，已包含 SDK、Node、Ohpm、Hvigor 和 HDC。官方下载 ZIP 的 SHA-256 已与官网核对，安装程序的华为数字签名有效。官方 CLI 1.3.1-stable 安装在 `D:\tools\harmony-cli`，不加入项目 npm 依赖。

本机命令示例（`DEVECO_CLI_STUDIO_PATH` 只设置在当前 PowerShell 进程，不改系统环境）：

```powershell
$env:DEVECO_CLI_STUDIO_PATH='D:\tools\DevEcoStudio'
$devecoCli='D:\tools\harmony-cli\node_modules\@deveco\deveco-cli\dist\cli.js'
cd D:\projects\market-monitor\apps\harmony
node $devecoCli build
node $devecoCli device list
```

源码目录的 `build` 产出未签名 HAP。真机调试需要先将最新 `AppScope`、`entry/src`（含生成模块）、工程配置及 Hvigor 文件同步到 `output/harmony-device`，保持签名副本中的本机签名设置；更新源码后必须同步变动文件，并确认源文件校验值一致再构建，防止安装旧代码。首次在该副本运行 `node $devecoCli signature generate`，后续运行 `node $devecoCli run --device <device-serial>`；不要使用 `--uninstall`，以保留应用数据。调试包只面向已授权设备，并非发行包。日常 `npm run check` 不会安装工具链、签名或打包 HAP/APK。

## 验证边界与下一步

`npm.cmd run check:harmony` 验证边界层 TypeScript、共享 JS 生成、工程 JSON 和依赖隔离。`node --test tests/harmony.test.cjs tests/public-stocks.test.cjs` 用真实字段布局的固定样例验证指数/个股身份、币种、源时间、部分成功、失败保留、空列表恢复、自选上限和双栏尺寸条件，并以 SDK 替身验证原生 HTTP 适配代码的解码、超时与资源释放；它不验证 ArkTS 编译及真实原生 API。

首次设备验收需要完成以下项目：

- DevEco 同步及完整 ArkTS 编译成功；启动入口、屏幕安全区、长列表和小屏布局正常。
- 真机网络加载真实报价；VIX 是现货、NQ 是连续期货、美债是收益率、情绪变化为点、USDT/USDC 为各自 CNY 参考价。源不可达时显示缺失，不能切演示数据。
- 添加/移除后重启恢复；移除全部后仍为空；断网重启恢复旧报价与源时间；本地读写失败不覆盖配置。
- 退到后台停止请求和定时器，返回前台刷新；部分数据源超时仍显示成功部分，无句柄泄漏或崩溃。
- 上述通过后继续推进历史；应用图标、名称、Bundle ID、目标 SDK、签名和发布材料在上架前确认。当前图标为开发占位图，尚未做发行设计。

本次真机已验证：签名构建和覆盖安装成功、应用启动正常，VIX/NQ/CNN/BTC 的真实行情及源时间可见；源失败会显示缺失提示，CNN 后续请求成功后可补齐；BTC 的较旧聚合快照继续按原时间标旧。修复 ArkUI `ForEach` 仅按标的键复用卡片导致的首次取数不更新问题，现按展示内容变化重建卡片。强制停止后重新打开可在刷新期间恢复缓存和原时间；移除 VIX 后重启仍保持移除，验收结束恢复原默认选择。未完成断网设备测试、读写故障注入、API 12 真机、竖屏及长时间前后台压力验收。

2026-12-02 双栏与个股验收：`npm.cmd run check`、上述 15 项测试、DevEco 原生 ArkTS 签名编译均通过，并在同一 MatePad 覆盖安装。全屏横屏确认左右两栏；右侧管理列表独立滚动，左侧保持原位置；缩为窄悬浮窗后自动出现标签页，可切换至个股且管理状态保留，恢复全屏后重新显示双栏。添加 AAPL、0700.HK 后分别取得腾讯真实 USD/HKD 报价及原始源时间；强制停止并重启后自选及缓存保留。移除两只测试股票后再次重启，仍为空列表；验收结束恢复全屏和原有自选。物理横竖屏旋转、分屏拖动、原生存储故障注入及长时间压力仍待验证，不能将窄悬浮窗验证等同于全部形态验收。

2026-12-02 主题验收：`npm.cmd run check`、98 项单元测试、DevEco 原生 ArkTS 签名编译通过，并在同一 MatePad 覆盖安装。全屏双栏下，亮色/暗色均覆盖报价、管理列表、七姐妹推荐按钮、输入框及原生控件；切换时保留未提交代码，分别强制停止并重启后恢复两种主题。主题存储失败的缓存回滚、读取失败与重试通过 SDK 替身测试；设备故障注入及 API 12 主题表现仍待验证。验收后清理临时输入，返回亮色监控页，保留原有 NVDA/TSLA 自选。

2026-12-02 排序验收：`npm.cmd run check`、101 项单元测试和 DevEco 原生签名编译通过；校验源码与签名工程一致后，在同一 MatePad 覆盖安装并启动。真机分别交换 VIX/CNN、NVDA/TSLA 的顺序，强制停止并重启后仍保持新顺序，再通过反向拖动恢复原排列，第二次重启确认恢复结果持久化。保留原有 NVDA/TSLA 自选、主题及行情缓存。旧指数记录迁移、增删和刷新保留顺序、空列表、无效目标及报价源时间由固定样例测试覆盖；API 12 真机、原生保存故障注入和长时间拖动边缘滚动尚待设备验收。

2026-12-02 长按无响应修复：移除刷新期间将 `onMove` 设为 `undefined` 的条件，排序回调始终保持注册；用 `SavedMarketState` 串行处理刷新与排序的持久化，手指按住期间不重建行情行。`npm.cmd run check`、104 项单元测试、DevEco 原生签名编译通过并覆盖安装。真机确认显示“处理中…”时仍可长按换位，刷新完成不会覆盖顺序；重启后指数和个股顺序保持，启动刷新期间也能反向拖动。另用底层触摸注入模拟按住标的名称 700ms 后拖动、松手，验证双向换位；验收结束恢复原有排列。并发刷新/排序的两种完成顺序、保存失败后继续刷新和再次排序已由回归测试覆盖。

工程约定参考华为官方[构建配置](https://developer.huawei.com/consumer/en/doc/harmonyos-guides-V5/ide-hvigor-build-profile-V5/)、[ArkTS 语言边界](https://developer.huawei.com/consumer/en/doc/doccenter-getting-started/arkts-more-cases)、[HTTP API](https://developer.huawei.com/consumer/en/doc/doccenter-references/api/js-apis-http)、[Preferences API](https://developer.huawei.com/consumer/en/doc/doccenter-references/api/js-apis-data-preferences)和[应用颜色模式 API](https://developer.huawei.com/consumer/en/doc/harmonyos-references/js-apis-inner-application-applicationcontext/)。

2026-12-02 SPCX 修复覆盖安装：重新生成共享模块并校验源码与 `output/harmony-device` 中 15 个源文件的 SHA-256 一致，使用现有本机调试签名完成 ArkTS 编译、HAP 签名及覆盖安装，未执行卸载。HUAWEI MatePad Mini 启动成功，原有 NVDA、TSLA、SPCX 自选及亮色主题保留；真机已显示 SpaceX / SPCX 的腾讯报价 137.50 USD、-0.30%、-0.42 USD，保留源时间 2026-12-02 05:00:01 UTC+8 并标注报价偏旧。界面截图与布局记录位于 Git 忽略的 `output/harmony-validation/installed.jpeg` 和 `installed-layout.json`。安装前本次修复已通过 `npm run check` 与 109 项单元测试；本次安装完成原生编译及设备显示验收，未增加历史走势图等新界面。

2026-12-02 刷新倒计时验收：指数、个股各自使用同一截止时间驱动倒计时和自动请求，逐秒显示剩余秒数；请求期间显示“更新中…”，结束后（含失败）重新等待 60 秒。`npm.cmd run check`、111 项单元测试、两种屏宽下 26 项浏览器倒计时/排序/自选回归通过。再次校验 15 个同步源文件一致，完成 DevEco 原生 ArkTS 签名编译并覆盖安装至同一 MatePad。真机确认两栏秒数递减、分别手动刷新后重置、完整一轮自动刷新后重新计时；强制停止并重启后 NVDA、TSLA、SPCX 自选顺序和暗色主题保持。失败重计时、拖动到期延后刷新由 SDK/定时器替身测试覆盖。设备验证截图与布局位于被 Git 忽略的 `output/harmony-validation/countdown-verified.jpeg` 和 `countdown-*.json`；未构建 Android APK。

2026-12-05 备用源验收：`npm.cmd run check`、118 项单元测试、DevEco 原生签名编译通过，校验全部 14 个源码及资源文件与签名工程一致后覆盖安装，NVDA/TSLA/SPCX 自选、顺序和主题保留。真机日志确认 CoinLore 返回旧快照，CoinGecko/Bitstamp/Coinbase 超时，CoinPaprika 连接失败；Bitfinex 成功提供 BTC/USD 最新成交，界面从 11 月 30 日的旧快照恢复至 14:05:06，再经手动刷新更新到 14:05:31，随后自动刷新更新到 14:06:40（均 UTC+8）。该来源不提供涨跌，界面显示“—”，没有混入别家来源的变化值。较旧结果、解析错误、部分失败、全部失败保留源时间、稳定币镜像日期比较由回归测试覆盖。原生日志增加公开来源主机名、HTTP 状态及失败代码以便后续排查。记录位于 Git 忽略的 `output/harmony-validation/fallback-*.json` 和 `fallback-verified.jpeg`；未构建 Android APK。

2026-12-05 自动优选验收：将固定顺序回退升级为按标的测速和成功率优选，`npm.cmd run check`、124 项单元测试和 DevEco 原生签名编译通过，并覆盖安装至同一 MatePad。首次并行探测全部候选耗时 8060ms，健康记录排除了快速返回旧快照的 CoinLore 和连接失败/超时来源；BTC 选择 Bitfinex，USDT 选择 jsDelivr，USDC 选择 Pages 镜像。随后手动刷新只查询这三个优选加密来源，整轮指数请求耗时 885ms，BTC 源时间更新至 14:15:47 UTC+8，自选和主题保留。最近 8 次成功率、失败降级、每 15 分钟重测、备用竞速不等待慢源、取消不误判来源失败及作用域隔离由可控时钟/请求回归测试覆盖；15 分钟自动重测未在设备上等待全周期验收。测速记录只在当前进程保留，进程重启重新探测。设备记录位于 Git 忽略的 `output/harmony-validation/ranked-*.json`；未构建 Android APK。

2026-12-05 紧凑布局覆盖安装：校验 20 个同步文件一致后，使用现有调试签名完成原生编译并覆盖安装至同一 MatePad，未卸载应用。双栏标题操作栏与状态行正常显示，行情列表起点对齐；NVDA/TSLA/SPCX 自选及暗色主题保留。打开个股管理可展开共享外观切换，关闭管理后收起。截图及布局记录位于 Git 忽略的 `output/harmony-validation/compact-*`；安装前已通过 `npm run check`、22 项鸿蒙相关测试及原生编译。
