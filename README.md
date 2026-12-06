# Market Monitor

## Windows 桌面小组件预览版（2026-12-05）

新增 `apps/windows`，生成 Windows x64 免安装 EXE。默认 360 × 600 的深色紧凑窗口，支持置顶、指数/美股/港股自选、标的管理、本地缓存和每轮结束后 60 秒刷新倒计时。复用共享核心和公开 HTTPS 适配器，无需另开行情服务或安装 Node.js；失败或较旧行情不会改写已有报价的源时间，悬停标的可查看完整源时间及来源。

- 拖动顶部标题区域移动；靠近屏幕工作区左右边缘 18 像素内松手，收起为 36 × 132 的「行情」窄条。鼠标移入展开，移开约 0.7 秒再次收起。支持多显示器坐标及系统缩放；上下边缘暂不收起。
- 展开后可拖回桌面；也可在设置中点击「取消贴边，移回桌面」。右上角支持切换置顶、收至系统托盘和退出；双击托盘图标恢复窗口。
- 设置和行情缓存在当前用户 AppData 中，窗口位置与置顶状态会保存。本版暂不提供历史走势、价格提醒、开机启动和自动升级。
- 右上角外观下拉框支持暗色、亮色和跟随系统，选择会保存在本机；跟随系统会实时响应 Windows 外观变化。已有用户默认保留暗色。
- 构建：`npm.cmd run package:windows`。交付文件：`output/windows/Market-Monitor-0.1.1-win-x64.exe`；同目录 `win-unpacked/Market Monitor.exe` 为展开版，需保留整个 `win-unpacked` 目录。预览版未做数字签名。
- 校验：`npm.cmd run check`、`npm.cmd test`；原生集成检查：`node scripts/test-windows.cjs --packaged`，使用独立测试配置，截图写入 `output/windows-smoke`。不构建 Android APK。

从 CPG 抽出的独立跨平台盯盘项目。已发布 Android，微信小程序和 VS Code 已有实现，HarmonyOS NEXT 原生端正在接入。各端共享基础指数目录、精度、涨跌单位、响应校验与过期判断；各端可限制自己的展示目录。

## 鸿蒙接入进度（2026-12-02）

- 已建立 `apps/harmony`：HarmonyOS NEXT / ArkTS / ArkUI / Stage 工程骨架，最低兼容 HarmonyOS 5.0.0（API 12）。目前目标 SDK 也暂设 API 12，设备联调及上架前根据实际 SDK 和发布要求调整。
- 首阶段实现指数列表、18 项目录的添加/移除、手动与前台每 60 秒刷新、返回前台刷新、Preferences 本地保存与报价缓存。空列表可持久保存；请求失败、较旧响应不会改写已有报价的源时间。退到后台停止定时刷新、取消网络请求。
- 直接复用 `core` 和 `public-market`，由构建脚本生成 ES 模块与类型声明；ArkTS 使用原生 HTTP 和字符串边界接入，不加载 React Native 或私有服务。原生 HTTP 使用共享 HTTPS 来源校验、GB18030/UTF-8 解码、单请求 8 秒与单轮 18 秒上限。
- 已使用 DevEco Studio 26.0.1.450 完成 ArkTS 原生编译，并生成设备调试签名，安装到 USB 连接的 HUAWEI MatePad Mini（API 26）。真机已显示 VIX 现货、NQ 连续期货、CNN 情绪与 BTC 报价、源时间和偏旧提示；修复首次取数后卡片仍显示占位值的列表复用问题，验证进程重启恢复缓存与标的选择。公开源仍可能超时，缺失时保留旧值。
- 鸿蒙端已接入指数与美股/港股自选。Pad 宽横屏自动显示左指数、右个股，两栏独立滚动；竖屏及窄窗口使用“指数 / 个股”标签。个股仅推荐美股七姐妹，支持代码添加、移除、本地保存、真实公开源刷新和源时间保留，初始为空。顶部支持亮色/暗色切换并记住选择，指数、个股与管理界面统一配色。已在 MatePad 验证横屏双栏、窄悬浮窗切换、个股增删/重启恢复，以及两种主题切换、重启恢复和输入内容保留，物理旋转仍待验收。当前为开发调试版，尚未发布；历史走势、桌面卡片及价格提醒尚未接入。签名构建工程位于被 Git 忽略的 `output/harmony-device`，源码工程保留空签名配置，证书与私钥不入库。

已增加美股、港股个股自选监控：浏览器与 Android 使用「指数 / 个股」页签，微信小程序从指数页进入「股票自选」，VS Code 提供独立「股票自选」侧栏。各端支持备选目录、手动添加/移除代码、本地保存自选、手动和前台定时刷新；共享股票身份、USD/HKD 单位、源时间和缓存合并规则。

Android、浏览器预览和鸿蒙的指数、个股均显示逐秒刷新倒计时。请求时显示“更新中…”，每轮请求结束后等待 60 秒再自动刷新；手动刷新同样重置倒计时，请求失败仍保留报价原始源时间。鸿蒙拖动期间到期会显示“松手后刷新”，后台停止计时和请求，返回前台重新刷新；空自选显示添加提示。

2026-12-02 修复手动添加 SPCX 等目录外股票在 Yahoo 不可达时没有报价的问题：所有手输美股、港股代码均先批量请求腾讯，按响应中的完整代码、交易所后缀、币种与普通股类型 `GP` 校验，不再依赖逐只加入目录；ETF、基金及缺少类型的响应不作为普通股报价。缺失项仍独立尝试 Yahoo。历史数据对目录外股票先读取已校验的源代码，再请求对应交易所的未复权日线。推荐列表仍仅显示美股七姐妹，自选与原始源时间保持不变。源码检查不包含设备安装，已安装的旧版本需更新后生效。

## 桌面小组件刷新倒计时（2026-12-05）

- Android 0.1.12（versionCode 13）为桌面组件加入逐秒倒计时。每轮检查结束后等待 60 秒，手动刷新同样重新计时；请求时显示“更新中…”，失败保留原始报价及源时间。通过用户可见的前台服务维持持续监控，常驻通知提供“停止持续刷新”，设置中也可停止或重新开启；删掉最后一个组件会停止服务。持续刷新优先于 JobScheduler，避免两套后台轮询重复请求。仅更新倒计时文字，无每秒网络请求。
- 停止持续刷新后回到约 15 分钟的持久化 JobScheduler 省电检查，显示按分钟更新的预计倒计时；到期未调度时显示“等待系统刷新”。系统省电、锁屏休眠、断网、强行停止仍可能延迟实际更新；重新打开应用或点击组件刷新可恢复已开启的持续监控。前台服务声明 `specialUse` 和持续桌面监控用途，无精确闹钟权限或常驻唤醒锁；使用本项目原签名覆盖安装，保留本地配置。
- 0.1.12 已覆盖安装到三星 SM-S9480，确认逐秒倒计时、连续自动检查、通知的停止操作和设置内恢复；停止后前台服务退出并安排 15 分钟省电任务，恢复后仅运行持续监控。`npm run check`、11 项小组件/原生行情回归及 9 项原生规则/倒计时测试通过，Release 编译与签名验证通过。安装包：`output/market-monitor-0.1.12-arm64-release.apk`。真机截图与日志仅保存在被 Git 忽略的 `output`。
- 2026-12-05 再次出现两个应用图标，已确认是同一包 `com.marketmonitor` 同时安装在主用户 0 和三星 `DUAL_APP` 用户 95；已仅卸载用户 95 的分身副本，保留主用户 0 的 0.1.12、应用数据及桌面组件。后续覆盖安装必须显式指定 `--user 0`，并复核分身用户未被重新安装；此规则已写入 `AGENTS.md`。

## 当前进度（2026-11-26）

- Android 0.1.10（versionCode 11）加入可调整大小的桌面行情小组件，最多选择 6 个指数或自选股票，显示价格、涨跌、源时间和偏旧标记；支持组件内刷新、配置及点击打开应用。应用设置提供“添加桌面小组件”和“管理价格提醒”，每个标的的走势弹窗也提供“价格提醒”。
- 价格提醒可分别设置严格大于（>）和严格小于（<）的阈值，留空关闭；满足条件后通知一次，源报价回到条件外才重新布防。删除标的同时清理其提醒。普通行情只检查 15 分钟内报价，情绪分数和稳定币日度参考检查 36 小时内报价；不使用请求时间替换源时间。提醒和自选均保存在本机。
- Android 指数和个股卡片右侧显示 `监控 > 22 (+0.5)` 等提醒条件；括号内为“目标值 − 当前报价”，按标的原始单位计算并随报价刷新，无报价时显示 `—`，旧报价沿用原时间。未设置时显示“＋提醒”。点击打开价格监控弹窗，选择大于 / 小于并输入目标值；保存后收起，取消或点击遮罩丢弃未保存的修改。留空保存关闭当前方向，另一个方向保留。首次启用申请系统通知权限，未获允许时在弹窗显示通知设置入口。提醒与设置页共用本地规则，演示模式禁用保存；前台随行情刷新检查，后台检查可能受系统省电影响而延迟。
- 桌面行情和提醒通过 Android JobScheduler 在后台约每 15 分钟检查，共享应用的公开 HTTPS 适配器，并支持应用进程未运行时启动 Headless JS。系统省电、任务配额和网络会影响执行时间；检查间隔内短暂穿越阈值可能无法捕捉。用户强行停止应用后需重新打开恢复后台任务。通知需要系统授权，拒绝时保留规则，不消耗触发状态；不需要桌面组件也可设置提醒。没有组件且无提醒规则时停止周期任务。
- 0.1.10 已覆盖安装到三星 SM-S9480，并在桌面加入组件，确认真实价格、源时间、配置及刷新入口正常；实际触发 BTC 测试通知后清除临时规则和通知。后台请求使用 Android 原生超时，并显式注册 RN 0.83 的任务完成桥，真机复核刷新约 8 秒后释放任务；手动刷新在 Android 12 及以上优先使用 expedited job，配额不足时回退普通任务。`npm run check`、85 项单元测试、4 项原生提醒规则测试及两种屏宽下 20 项历史/设置界面测试通过。安装包：`output/market-monitor-0.1.10-arm64-release.apk`。

- Android 0.1.9（versionCode 10）移除指数卡片前的关注勾选框、只看关注筛选及点击名称切换关注提示，直接展示已添加的监控列表；保留标的、别名、主题和行情缓存。已沿用原发布签名通过 Wi-Fi ADB 覆盖安装到三星 SM-S9480，并启动确认版本为 0.1.9、指数卡片正常显示且无勾选框。`npm run check` 和两种屏宽下 16 项列表/设置界面测试通过。安装包：`output/market-monitor-0.1.9-arm64-release.apk`。

- Android 0.1.8（versionCode 9）修复手机上的历史折线图和列表因 Yahoo 不可达而空白：NQ/GC/CL 连续期货与美元指数、港币离岸人民币使用新浪日线；目录内 20 只美股/港股及美港现货指数使用腾讯未复权日线；VIX 使用 Cboe 官方现货日线，30 年美债收益率使用 Cboe TYX 历史并从指数值除以 10 转换为百分比；BTC 使用 CoinLore UTC 日线，USDT/CNY 和 USDC/CNY 分别请求 Currency API 日期归档，明确标注日度参考、非实时。手机网络逐项检测 38 个内置标的，其中 37 个取得真实历史；CNN 源仍会拒绝请求或超时，不用其他情绪指数替代。
- 历史按来源、标的和时间区间独立保存到本地，最多 48 份；重启或刷新失败保留旧值及源日期，空响应不覆盖记录。稳定币归档并发最多 10 个、复用已缓存日期，缺失日期不插值、不计算跨缺口的日涨跌。`npm run check` 和 82 项单元测试通过。

- Android 0.1.7（versionCode 8）将添加指数、添加个股及个股备选目录统一收进右上角“设置”，行情页收起添加表单；从走势弹窗编辑时会打开设置并保留原有编辑内容。指数与个股均接入原生下拉刷新，切换页面时刷新当前页，设置展开时避免编辑中的误触刷新。显示统一为原小号字号和紧凑间距，移除大小号选项；升级忽略并清理旧 `cardSize` 偏好，保留自选、主题和行情缓存。
- 0.1.7 已覆盖安装到三星 SM-S9480，真机复核设置内的指数/个股添加面板、收起后无添加表单的主页面、小号 AAPL 卡片和两页下拉操作；指数下拉后可见报价更新，原有 AAPL 自选与价格保留。`npm run check`、72 项单元测试和两种屏宽下 44 项界面测试全部通过。安装包：`output/market-monitor-0.1.7-arm64-release.apk`。

- Android 0.1.6（versionCode 7）为内置 20 只美股/港股增加腾讯免费公开行情源，先批量请求已校验的股票目录，缺失项再尝试 Yahoo；手输的目录外代码仍保留 Yahoo 的股票类型校验，不用无类型标识的数据猜测资产。修复手机上 Yahoo 返回 HTTP 403 导致 AAPL 无价格的问题，源故障提示改为“行情源暂不可用”。美股使用源响应的美东时间并校验夏令时，港股使用源响应的 UTC+8 时间；保留 USD/HKD 和类别股身份，不把请求时间当作报价时间。手机直接请求已取得 20/20 项报价，AAPL 为 355.58 USD，源时间为 2026-11-25 16:00:02 美东时间。`npm run check` 和 72 项单元测试通过。
- 0.1.6 已覆盖安装到三星 SM-S9480。真机确认 AAPL 显示 355.58 USD、+0.43%，强制停止并重新打开后，自选及价格仍显示；指数缓存也在启动时恢复，报价保持原源时间。正式包：`output/market-monitor-0.1.6-arm64-release.apk`。

- Android 0.1.5（versionCode 6）修复个股报价缓存损坏时可能将已保存自选当作空列表覆盖的问题。自选与报价独立恢复，代码和别名合并为一份本地 v2 记录，兼容读取旧版数据；添加、编辑、删除等待本地保存成功后才更新界面，保存失败保留原列表。指数和美股/港股的报价已验证可在重启且行情请求失败后恢复，并保留币种和原始源时间。`npm run check`、66 项单元测试、两种屏宽下 26 项自选/缓存/网络界面回归通过；历史图表缓存本次未改动。

- Android 0.1.4（versionCode 5）接入无需密钥的免费加密行情备用源：CoinLore 提供 BTC/USD 聚合快照，Currency API 通过 Cloudflare Pages/jsDelivr 分别提供 USDT/CNY、USDC/CNY 日度参考价。已在三星手机直接验证接口可达；稳定币卡片明确显示“日度参考价（非实时）”及源日期，不使用 USD/CNY 或固定美元挂钩值代替，日度参考不附带虚构涨跌。可达的 CoinGecko 仍参与合并，始终保留较新的原始源时间。`npm run check`、63 项单元测试、两种屏宽下 4 项网络/界面回归通过。
- 0.1.4 已在三星 SM-S9480 通过 Wi-Fi ADB 覆盖安装，2026-11-26 20:09（北京时间）界面复核 BTC/USD 60,848.43、USDT/CNY 6.6613、USDC/CNY 6.6684；两种稳定币均注明日度参考及源日期 2026-11-26 UTC。修复 React Native 简化 URL 实现对 CDN 文件路径的兼容问题，并将共享核心与公开行情包的 `dist` 声明为 Release JS 打包输入，避免增量构建复用旧行情代码。安装包：`output/market-monitor-0.1.4-arm64-release.apk`。

- Android 0.1.3（versionCode 4）已重新生成 ARM64 正式包并通过 Wi-Fi ADB 覆盖安装到三星 SM-S9480，保留原有应用数据。包内已核对包含 VIX 现货、美债 30 年收益率和美股指数的新浪数据源修复；0.1.2 旧包未包含这些当天新增的代码。安装包为 `output/market-monitor-0.1.3-arm64-release.apk`，沿用原发布签名，`npm run check` 和 11 项公开行情/原生客户端测试通过。真机直接请求新浪 VIX 与美债源成功，CoinGecko 请求连接被重置，Yahoo 请求返回 HTTP 429；加密行情可达性仍受手机网络影响。
- 0.1.3 真机界面已复核 VIX 28.28 和 30 年美债收益率 5.251%，均按原始源时间标记为旧报价；原有自选与小号卡片设置保留。BTC、USDT/RMB、USDC/RMB 仍缺失，CNN 后续刷新也曾失败并保留旧值，界面明确列出本次未取得的报价。

- Android 0.1.1 已改为手机直连公开 HTTPS 行情源，指数、个股和历史数据使用独立的无凭据适配包 `@market-monitor/public-market`，无需电脑行情服务或用户填写服务地址。浏览器、小程序及 VS Code 继续使用 Market API；私有源凭据保留在服务端。Release 使用独立签名并内置 Hermes 字节码，修复 0.1.0 仍指向模拟器地址造成手机无法取数的问题。

- 已完成：独立项目和共享核心、18 项行情目录、20 只美股/港股备选、三端指数与个股自选、标的新增/编辑/删除、本地保存和源时间保留。新目录按需添加，原有默认指数保持 12 项，个股初始自选仍为空。
- 已完成浏览器交互验收：390px 与 320px 两种宽度，覆盖名称编辑、目录替换、删除至空后重载与重新添加、美股重复代码与更换代码、港股备选添加及币种保留、请求失败保留旧报价和源时间。修复浏览器目录单选和页签未暴露选中状态的问题。Android 和浏览器已移除指数关注勾选及筛选，直接展示监控列表。
- 已完成真实公开源可达性检查：2026-11-24 21:51（北京时间）诊断返回 18/18 项目录行情及 AAPL、MSFT、NVDA、0700.HK、9988.HK 报价，源请求无错误；另逐项检查全部 20 只个股备选，均返回身份、币种正确的报价。首轮 CoinGecko/CNN 曾失败，后续请求恢复；单次成功不代表持续可用。腾讯、新浪保留响应中的北京时间，CNN 缺少源时间时不再使用接收时间补齐。
- 微信端提供 14 项可选目录、默认 8 项，隐藏 BTC、比特币恐惧贪婪、USDT/RMB 和 USDC/RMB，并清理旧配置/缓存中的这些条目；Android、浏览器和 VS Code 保留完整 18 项目录。
- Android 已完成首次原生编译：x86_64 调试 APK 已安装到 Pixel 6 / API 36 模拟器，并正常启动。已检查指数与美股真实行情、大小卡片切换、重启后小号设置和自选恢复，以及后台返回前台；崩溃缓冲区未发现记录。SDK 36、NDK 27.1.12297006 和 WHPX 加速均已就绪。
- 验证范围：浏览器交互测试使用显式演示行情；Android Release 在关闭电脑的行情服务和 Metro 后，从公开源加载真实指数、美股/港股报价及历史图表，已检查拖动和逐日箭头。部分数据为延迟、日度或休市旧报价，保留源时间。小程序开发者工具、VS Code 扩展宿主和 Android ARM 真机仍需分别验收。
- 后续衔接：继续小程序、VS Code 及 Android ARM 真机验收；仅在明确要求时编译或打包其他 APK。跨设备同步和提醒尚未实现。

## 标的管理

指数与个股监控均支持添加、编辑和删除，配置保存在各端本机。

浏览器和 Android 统一使用小号字号和紧凑卡片，保留名称、报价、涨跌、来源提示及数据时间。右上角“设置”提供“添加指数”和“添加个股”，个股代码输入与备选目录均在设置内；日常行情页不显示添加表单。Android 指数和个股列表均支持在顶部下拉刷新，保留按钮刷新作为另一种操作方式。

「设置 → 外观主题」支持「暗色 / 亮色 / 跟随系统」，默认跟随系统，并在本机记住选择。跟随模式会响应系统主题变化；手动选择的主题保持固定。指数、个股、编辑框和状态栏一起切换，浏览器预览的背景和控件配色同步适配。切换主题不重置编辑内容或自选，不改变报价及源时间。

浏览器和 Android 的设置不包含行情服务地址或连接按钮。`apps/android/src/config.ts` 为浏览器提供同源服务地址，为 Android 提供 `native:public-https:v1` 缓存来源标识；原生网络请求由 `marketClient.native.ts` 直接发往公开 HTTPS 源。升级时保留自选和主题并统一使用小号，旧模拟器来源的报价缓存不会混入直连来源。

- 指数：点击「添加标的」，从本端支持的行情目录选择（Android、浏览器、VS Code 为 18 项，微信为 14 项）；卡片上的「编辑」可修改显示名，或替换为尚未添加的目录标的。删除会从监控列表移除，也可重新添加。已有用户保留本端支持的条目；删除到空列表后再次打开仍为空。
- 个股：可输入美股或港股代码和可选显示名，或展开「推荐标的 · 美股七姐妹」一键添加，已添加的选项会禁用。推荐仅包含苹果 AAPL、微软 MSFT、英伟达 NVDA、特斯拉 TSLA、亚马逊 AMZN、谷歌 A 类 GOOGL、Meta META。港股输入 `700`、`00700`、`0700.HK` 均规范为 `0700.HK`，不与美股代码混淆。点击「编辑」后修改代码/显示名并保存，也可取消。更换代码保留列表顺序，清理旧代码的缓存与名称；重复代码不允许保存。显示名留空恢复行情名称。
- 显示名不会改变原始标的、市场、计价币种、精度或报价时间。页面同时保留原名称/代码信息，修改代码后不会将旧标的的报价搬给新标的。
- VS Code：侧栏标题栏可添加标的，条目菜单可编辑/删除；命令面板也提供对应命令。各端配置尚不跨设备同步。

原有默认 12 项：VIX、CNN 恐惧贪婪、纳斯达克 100 期货、BTC、比特币恐惧贪婪、黄金期货、美元指数、WTI 原油期货、30 年美债收益率、HKD/CNY、USDT/RMB、USDC/RMB。新增 6 项备选：恒生指数、恒生科技指数、恒生中国企业指数、标普 500、道琼斯工业指数、纳斯达克综合指数，均为现货指数，单位为点。

## 项目结构

```text
apps/
  android/                 React Native Android 项目
  harmony/                 HarmonyOS NEXT ArkTS/ArkUI 原生工程骨架
  browser/                 复用 Android 页面和核心的本地浏览器预览
  wechat/                  原生微信小程序
  vscode/                  VS Code 侧栏和状态栏插件
packages/
  core/                    无平台依赖的 TypeScript 指数模型、校验、显示和合并逻辑
  public-market/           无平台依赖、无私有凭据的公开 HTTPS 数据源适配器
services/
  market-api/              独立 Node 行情服务与数据源适配器
scripts/                   小程序核心同步、插件打包构建、静态检查
tests/                     核心、HTTP 服务与客户端集成测试
```

```mermaid
flowchart TD
  Providers[行情数据源适配器] --> API[独立 Market API]
  Providers --> Android[Android 直连 HTTPS]
  Providers --> Harmony[鸿蒙 NEXT 直连 HTTPS]
  API --> WeChat[微信小程序]
  API --> VSCode[VS Code 插件]
  Core[共享指数核心] -.-> API
  Core -.-> Android
  Core -.-> Harmony
  Core -.-> WeChat
  Core -.-> VSCode
```

## 安装和验证

需要 Node.js 22 或以上。Windows PowerShell 使用 `npm.cmd`，避免本机执行策略拦截 `npm.ps1`。

```powershell
cd D:\projects\market-monitor
npm.cmd install
npm.cmd run check
npm.cmd test
```

`check` 构建共享核心、行情服务和插件，检查 Android TypeScript，验证小程序 JS/JSON，并生成、检查鸿蒙共享模块和工程 JSON。不会构建 APK 或 HAP，也不等于鸿蒙 ArkTS 编译通过。首次安装或修改核心后，需要运行对应客户端的准备命令，让客户端取得共享核心的最新版本。

真实行情源诊断单独运行：

```powershell
npm.cmd run diagnose:market
```

该命令固定使用公开源开发适配器，不加载 `.env` 或私有凭据，不修改预览模式。检查全部 18 项目录行情及 AAPL、MSFT、NVDA、0700.HK、9988.HK 五只样例股票，输出数值、源时间和「近期报价 / 旧报价 / 缺失」状态，并保存到 `output/market-diagnostics.json`。缺失项会使命令以退出码 1 结束；旧报价不作为请求失败，休市行情和日度情绪指标也可能标为旧。报告只代表当次取价结果，不验证每只股票或承诺数据源持续可用。

浏览器交互测试单独运行：

```powershell
npm.cmd run test:browser
```

Windows 默认使用已安装的 Microsoft Edge；其他系统先运行 `npx playwright install chromium` 安装测试浏览器。可通过 `PLAYWRIGHT_CHANNEL` 指定其他已安装的 Chromium 浏览器通道。测试自动在 `127.0.0.1:4174` 启动独立演示服务，每项使用隔离的浏览器存储，不影响日常 `4173` 预览的自选。失败截图和追踪保存在 `output/browser-tests`，不进入 Git。浏览器测试不替代三端原生环境验收。

## 启动行情服务

```powershell
npm.cmd run dev:api
```

默认仅监听 `127.0.0.1:8787`，使用从原项目迁入的公开源开发适配器。`GET /v1/indices` 返回行情；`GET /v1/indices/catalog` 返回目录；`GET /health` 返回服务状态。首次冷加载可能需要数十秒，客户端超时后可以再次刷新。数据源失败时保留最近报价及其原时间；完全无数据时返回 503。

`GET /v1/stocks?symbols=AAPL,BRK-B,0700.HK` 返回股票自选行情，每次最多 20 个代码。支持 `BRK.B` 与 `BRK-B` 的统一处理，以及港股数字代码的补零与 `.HK` 后缀规范化。响应包含 `market: US/HK`、对应的 `currency: USD/HKD`、名称、常规交易时段价格、相对前收涨跌、源时间以及逐项错误。股票查询按市场与规范代码缓存，局部失败不清空其他股票，也不刷新旧报价的时间。合法但无报价的代码保留空白并报告错误，不代表已验证上市资格。

个股开发适配器取 Yahoo 的美股普通股报价（含美股上市 ADR）或港股普通股报价。美股只接受受支持的美国交易所、`EQUITY` 类型和 USD 币种；港股只接受 `HKG` 交易所、`EQUITY` 类型和 HKD 币种，缓存键分别为 `US:AAPL`、`HK:0700.HK`，美股价格保留两位小数、港股三位小数，不混入盘前盘后价格。当前不包含 ETF、A 股和价格提醒。数据源可能限流或延迟，休市后旧报价按源时间显示。`MARKET_PROVIDER=cpg` 目前仅支持原指数接口，未接个股私有源或历史源。

`GET /v1/history?kind=index&id=vix&range=6mo` 返回日度历史，个股示例为 `kind=stock&id=0700.HK`。区间支持 `1mo`、`3mo`、`6mo`、`1y`，按日历月截取；响应校验标的、单位、源日期和时间。新浪提供连续期货及美元指数、港币离岸人民币日线，腾讯提供通过身份、币种及普通股类型校验的美股/港股和美港现货指数日线；目录外股票先从腾讯报价响应确认交易所代码，不猜测纳斯达克后缀。Cboe 提供 VIX 现货和转换为百分比单位的 TYX 30 年收益率日线；Yahoo 保留为可达时的备用源。个股为未复权收盘价，拆股与分红可能影响区间涨跌；正在交易的日线不作为已完成收盘。CNN 和 Alternative.me 提供日度情绪分，变化以点计。BTC 使用 CoinLore 完整 UTC 日线；USDT 与 USDC 分别取 Currency API 各自 CNY 日期归档，属于非实时日度参考价；CoinGecko 每日 UTC 采样作为备用，不称为交易所收盘价。历史接口按标的和区间缓存 5 分钟并合并并发请求，添加 `refresh=1` 可主动刷新。失败时保留上次数据与源日期，首次无数据返回 503；不会自动退回虚拟历史。演示模式显式标注“虚拟历史，非真实行情”。

可以把 `.env.example` 复制为 `.env` 修改端口和来源。`.env` 不进入 Git。

- `MARKET_PROVIDER=development`：独立采集公开源，不依赖原 CPG App。迁入腾讯、新浪、CoinGecko、Yahoo、CNN、Alternative.me。各源可达性不同，缺失项保持空白，不用其他品种冒充。
- `MARKET_PROVIDER=demo`：显式演示数据，三端都会显示“演示”。用于无网络的界面联调。
- `MARKET_PROVIDER=cpg`：可选的私有过渡适配器；仅在服务器 `.env` 中配置 `CPG_INDEX_URL` 和 `CPG_READ_KEY`。不会把原服务密钥下发给客户端，不接入交易接口。

该服务当前用于本地开发，尚无公众用户认证、商业行情授权、收费、限流和生产部署配置。面向公众开放前需要接入有对应展示与分发权的数据源及用户体系。开发源的可调用性不代表商业授权。

## 浏览器预览

```powershell
npm.cmd run start:browser
```

打开 `http://127.0.0.1:4173`。预览直接复用 Android 的 `App.tsx`，支持添加、编辑、删除标的、刷新和设置，浏览器本地保存配置。页面以手机宽度展示，修改源码后刷新浏览器即可查看。它用于界面预览，原生手势、安全区和系统集成仍需真机验证。

切换「个股」后输入美股/港股代码添加自选，也可展开「推荐标的 · 美股七姐妹」选择。初始自选为空，不自动添加。演示模式为 20 只目录股票提供显式虚拟数值；其他代码显示“暂无演示数据”，不会编造股票信息。美股与港股合计最多关注 20 只，点击卡片上的「删除」移除自选。

默认使用带明确提示的演示数据，不依赖外部行情网络，也不构建 APK。预览进程内置同源行情服务，无需另外启动 `dev:api`。需要查看公开源行情时，在启动前设置 `$env:MARKET_PROVIDER='development'`；恢复演示可设为 `demo`。可用 `$env:BROWSER_PORT='4174'` 调整端口。预览仅监听本机，不加载 `.env`，不发布到互联网。

## Android

React Native 0.83.6，独立包名 `com.marketmonitor`，使用官方对应版本模板建立 Android 工程；与原交易 App 可同时安装。需要 JDK 17、Android SDK Platform 36、Build Tools 36.0.0 和 NDK 27.1.12297006。本机已补齐这些组件，SDK 位于 `D:\Android\Sdk`，通过被 Git 忽略的 `apps/android/android/local.properties` 指向该目录。工程配置、自动链接配置和 JS bundle 检查不等于已完成原生编译。

原生 Android JS bundle 检查可独立运行（不编译或打包 APK）：

```powershell
npm.cmd run check:android
```

该命令通过 Metro 按 Android 平台解析和转换 JS 及依赖，产物保存在 `output/android`，不进入 Git。已验证发布模式 JS bundle 可生成、开发模式 `/index.bundle?platform=android` 返回 HTTP 200、行情 API 可返回完整 18 项目录及美股、港股样例报价。另已完成 x86_64 调试 APK 的原生编译和模拟器安装，原生验收范围见下文。

本机已安装 Android Emulator 和 `system-images;android-36;google_apis;x86_64`，并创建 `MarketMonitor_API36` 虚拟手机（Pixel 6、1080×2400、3GB RAM、4 核、WHPX 加速）。AVD 数据位于 `D:\Android\Avd\MarketMonitor_API36.avd`，不放入仓库；时区设为上海。无需登录 Google 账号即可进入系统桌面。已验证首次启动及重启后 `sys.boot_completed=1`，模拟器通过 `10.0.2.2:8787/health` 和 `10.0.2.2:8081/status` 均可收到 HTTP 200。

```powershell
npm.cmd run start:emulator
```

该命令从 `ANDROID_HOME`、`ANDROID_SDK_ROOT` 或本机 `local.properties` 定位 SDK，检查虚拟设备和硬件加速后打开模拟器窗口，不编译或安装 APK。启动日志写入被 Git 忽略的 `output/android-emulator.log`，关闭模拟器窗口即可退出。首次启动可能需要数分钟。可用 `npm.cmd run start:emulator -- 其他AVD名称` 启动已配置的其他虚拟设备。

```powershell
# Android 界面开发：启动 Metro；行情直接通过 HTTPS 获取
npm.cmd run start:android
```

只有明确准备运行到设备时才执行 `npm.cmd run run:android`，它会编译并安装 debug 应用。Release 使用独立签名：Gradle 从被 Git 忽略的 `apps/android/android/keystore.properties` 读取 `storeFile`、`storePassword`、`keyAlias` 和 `keyPassword`，缺少签名配置时会拒绝构建，不会使用模板 debug 密钥。当前项目的签名密钥保存在本机用户目录 `.android/market-monitor-release/`，不放入仓库或安装包，后续更新需沿用同一密钥。

用户明确要求打包时，可在 `apps/android/android` 执行 `./gradlew.bat :app:assembleRelease "-PreactNativeArchitectures=arm64-v8a" --console=plain --max-workers=4`。Release 将界面 JS 与 Hermes 字节码内置到 APK，支持 ARM64、Android 7.0 及以上版本，运行不依赖 Metro。0.1.1（versionCode 2）沿用 0.1.0 的发布签名，可覆盖安装并保留自选。原生客户端通过受限的公开 HTTPS 域名获取数据，继续禁止明文 HTTP。外部源失败时保留已有报价及原始时间，不退回演示价格。

本次在用户要求后，已用以下命令为当前 x86_64 模拟器构建调试 APK：

```powershell
cd apps/android/android
.\gradlew.bat :app:assembleDebug "-PreactNativeArchitectures=x86_64" --console=plain --max-workers=4
```

构建产物为 `apps/android/android/app/build/outputs/apk/debug/app-debug.apk`，另复制到 `output/market-monitor-debug-x86_64.apk` 便于本机预览；约 33MB，均不进入 Git。此包仅含 x86_64 原生库，使用项目模板 debug 签名，运行时依赖 Metro 提供 JS；不能作为 ARM 手机安装包或独立正式发布包使用。

已在 `MarketMonitor_API36` 安装并启动 `com.marketmonitor/.MainActivity`。实际检查了指数/个股页面及真实报价、卡片大号与小号切换（VIX 卡片高度约 445px / 265px）、强制停止后重新打开恢复小号设置和 AAPL 自选、从后台回到前台。Android 崩溃缓冲区未发现记录。未进行 ARM 真机、离线启动、长时间后台运行或正式发布验收。

Android 的公开行情适配器与服务端复用解析和身份校验：VIX 为现货，NQ 为连续期货，美债为收益率，稳定币为各自 CNY 市场价，情绪变化以点计。网络请求保留源时间，取消或失败不会让旧数据显示为刚更新。私有 CPG 适配器、服务器环境变量与密钥不会进入 Android 依赖或安装包。

指数报价优先使用腾讯、新浪 HTTPS 源：VIX 现货、NQ 连续期货、黄金/WTI 期货、美元指数、30 年美债收益率、HKD/CNH、恒生/恒生科技/国企指数及三大美股现货指数，共 13 项。黄金、原油及港股指数有腾讯/新浪双源，重复报价按源时间取较新记录。美债采用新浪收益率字段及源 Unix 时间戳，不读取债券价格；美股指数采用新浪北京时间字段。国内源缺失时再请求 Yahoo，海外情绪/加密请求与补缺并行；Yahoo 网络故障会停止本轮排队请求，避免逐项等待超时。

CNN 情绪和 Alternative.me 加密情绪仍依赖海外源，普通网络下无法保证全部可达。BTC 新增 CoinLore 免费聚合报价，USDT/USDC 新增 Currency API 各自 CNY 日度参考价，手机实测可达；日度参考明确标注非实时并保留源日期。Android/浏览器会列出当前列表中本次未取得的报价并保留旧值与原时间。不会用国内其他情绪指标、USD/CNY 或虚拟报价补齐。以上 13 项的无海外网络回归已通过模拟海外请求全部失败验证；具体手机和运营商的可达性仍需实测。历史图表使用独立日线接口，已接入新浪、腾讯、Cboe、CoinLore 和 Currency API 日期归档；CNN 历史仍可能被拒绝或超时。

本机 USB 真机联调前，在运行 Android 命令的 PowerShell 中设置 `$env:ANDROID_HOME='D:\Android\Sdk'`，并将 `$env:Path="$env:ANDROID_HOME\platform-tools;$env:Path"` 加入当前终端的工具路径。连接并由用户在手机上允许 USB 调试后，用 `adb devices` 确认状态为 `device`；如有多台设备，后续命令用 `adb -s <设备序列号>` 指定目标。调试包可通过 `adb reverse tcp:8081 tcp:8081` 转发 Metro；Release 安装包内置 JS，无需端口转发。只有明确要求运行到设备时才执行上述 `run:android` 编译安装步骤。

三星手机覆盖安装使用 `adb -s <设备序列号> install --user 0 -r <安装包路径>`，限定到主用户。安装后用 `adb shell pm list users` 和各用户的 `pm list packages --user <用户ID> com.marketmonitor` 检查重复副本；分身用户 ID 必须现场确认。本机用户 95 为 `DUAL_APP`；修复重复图标时仅执行 `adb -s <设备序列号> shell pm uninstall --user 95 com.marketmonitor`，不卸载用户 0，不删除整个分身用户或其他应用。

支持：监控列表管理、手动/下拉刷新、前台定时刷新、切回前台刷新、本地设置与最近快照、逐项数据时间和过期标记。Android 和浏览器的标的卡片提供走势图标，点击打开可刷新、关闭的弹窗：线型图显示区间涨跌、最高/最低与截至日期，历史列表按日期倒序并以每页 10 条翻页，底部切换 1 月、3 月、6 月和 1 年。原编辑/改名入口保留在弹窗底部。历史服务不可用时提示重试；切换标的或区间会取消旧请求。Android 另支持桌面小组件和本机价格通知，设置入口见上方 0.1.10 说明。

## HarmonyOS NEXT

工程目录为 `apps/harmony`，接入流程、范围及原生验收清单见 [鸿蒙开发说明](apps/harmony/README.md)。先生成共享模块，再用 DevEco Studio 打开工程：

```powershell
npm.cmd run prepare:harmony
npm.cmd run check:harmony
```

两条命令均不编译或打包 HAP。工程不包含开发者证书、签名密钥或设备授权，也不依赖电脑行情服务；首次启动需在设备上验证公开行情源实际可达性。

## 微信小程序

微信端不展示 BTC、比特币恐惧贪婪、USDT/RMB、USDC/RMB；首页默认 8 项、添加/编辑目录提供 14 项。加载时会迁移旧自选并清理微信本地缓存，收到完整行情响应时也只保留微信允许展示的条目。Android、浏览器、VS Code 及共享 API 继续提供完整目录，微信限制位于自己的适配层。

```powershell
npm.cmd run prepare:wechat
```

微信开发者工具导入 `apps/wechat`。默认 `touristappid` 用于建立工程；真机预览、上传和发布应在本地配置自己的 AppID。页面设置默认连接 `http://127.0.0.1:8787`，用于电脑上的开发者工具联调。本地 HTTP 调试需要在开发者工具的本地设置中允许跳过域名/HTTPS 校验；这不适用于线上发布。真机需要可达的地址。

上线时必须换为自己的 HTTPS 行情服务地址并配置 request 合法域名。页面使用 `wx.request`，不会把手机侧的免费源请求逻辑复制到小程序。支持关注选择、本地缓存、定时/手动/下拉刷新、前后台生命周期。

## VS Code

VS Code 插件 0.2.1 直接复用 Android App 的卡片页面，支持指数 / 个股、标的管理与排序、别名、主题、60 秒刷新倒计时、历史曲线/逐日列表及本机价格提醒。活动栏提供行情摘要，状态栏默认显示前三个指数；点击可打开完整监控面板。默认直连与 App 相同的公开 HTTPS 源，无需另外运行行情服务。

从 [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=hkle.market-monitor-vscode) 安装（发布者 `hkle`），或执行 `code --install-extension hkle.market-monitor-vscode`。

本地安装可运行 `npm.cmd run package:vscode` 生成 `output/market-monitor-vscode-0.2.1.vsix`，再用 VS Code 的「扩展：从 VSIX 安装」选择该文件；也可运行：

```powershell
code --install-extension output/market-monitor-vscode-0.2.1.vsix --force
```

安装后点击左侧 Market Monitor 图标，或从命令面板运行 `Market Monitor: 打开市场监控`。面板右上角「设置」管理主题和自选，卡片走势图标打开历史，「＋提醒」设置严格大于 / 小于的目标价。提醒通过 VS Code 通知显示，重复/较旧源时间、演示及过期报价不触发；回到条件外后重新布防。关闭面板后继续每轮结束等待 60 秒检查，退出 VS Code 后停止。

`marketMonitor.statusBarItems` 控制状态栏条目数，`marketMonitor.notifications` 启停价格通知。需要自定义服务时设 `marketMonitor.dataSource=api` 并填写 `marketMonitor.apiUrl`。各端的自选、缓存与提醒分别保存在本机，不跨端同步；升级迁移旧侧栏版的自选和别名。Android 桌面小组件由 VS Code 侧栏和状态栏承担桌面展示功能。

共享核心、公开行情适配器与 App 页面均打入插件，不依赖仓库或 workspace 包。源码开发可运行 `npm.cmd run build`，用 VS Code 打开 `apps/vscode` 后按 F5 启动扩展开发宿主。更多设置见[中英文插件说明](apps/vscode/README.md)。

## 数据口径与迁移范围

- `ndx` 保留原稳定键以兼容原接口，但显示明确为 **纳斯达克 100 期货**，不称为现货指数。
- VIX 仅取现货。美债收益率不使用债券期货价格替代。
- 情绪指标涨跌以“点”显示，普通行情涨跌以 `%` 显示；收益率本身也带 `%`。
- 汇率和稳定币保留四位小数；USDT、USDC 使用各自的人民币市场价。
- `ts` 为该条报价的源时间戳；腾讯、新浪文本源的日期与时间明确按 UTC+8 解析，不依赖服务器时区。缺少或无效的源时间不以接收时间补齐，客户端读缓存不会把时间刷新为现在。
- 原项目来源：`src/services/indexMonitor.ts`、`src/components/IndexMonitorSection.tsx`、`scripts/trades-store/app.py` 的指数行情部分。原目录、精度、单位和过期原则复用；账户、IBKR 合约解析、交易计划、通知、桌面小组件和设备签名依赖未迁入。
- 原 CPG 项目保持不变。本项目无已配置部署目标，当前只在本地开发和验证。
