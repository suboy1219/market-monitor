# Market Monitor

从 CPG 抽出的独立跨平台盯盘项目。第一阶段迁移指数监控，覆盖 Android、微信小程序和 VS Code。三端共享基础指数目录、精度、涨跌单位、响应校验与过期判断；各端可限制自己的展示目录。

已增加美股、港股个股自选监控：浏览器与 Android 使用「指数 / 个股」页签，微信小程序从指数页进入「股票自选」，VS Code 提供独立「股票自选」侧栏。各端支持备选目录、手动添加/移除代码、本地保存自选、手动和前台定时刷新；共享股票身份、USD/HKD 单位、源时间和缓存合并规则。

## 当前进度（2026-11-24）

- 已完成：独立项目和共享核心、18 项行情目录、20 只美股/港股备选、三端指数与个股自选、标的新增/编辑/删除、本地保存和源时间保留。新目录按需添加，原有默认指数保持 12 项，个股初始自选仍为空。
- 已完成浏览器交互验收：390px 与 320px 两种宽度，覆盖关注筛选、名称编辑、目录替换、删除至空后重载与重新添加、美股重复代码与更换代码、港股备选添加及币种保留、请求失败保留旧报价和源时间。修复浏览器关注框、目录单选和页签未暴露选中状态的问题。
- 已完成真实公开源可达性检查：2026-11-24 21:51（北京时间）诊断返回 18/18 项目录行情及 AAPL、MSFT、NVDA、0700.HK、9988.HK 报价，源请求无错误；另逐项检查全部 20 只个股备选，均返回身份、币种正确的报价。首轮 CoinGecko/CNN 曾失败，后续请求恢复；单次成功不代表持续可用。腾讯、新浪保留响应中的北京时间，CNN 缺少源时间时不再使用接收时间补齐。
- 微信端提供 14 项可选目录、默认 8 项，隐藏 BTC、比特币恐惧贪婪、USDT/RMB 和 USDC/RMB，并清理旧配置/缓存中的这些条目；Android、浏览器和 VS Code 保留完整 18 项目录。
- Android 已完成首次原生编译：x86_64 调试 APK 已安装到 Pixel 6 / API 36 模拟器，并正常启动。已检查指数与美股真实行情、大小卡片切换、重启后小号设置和自选恢复，以及后台返回前台；崩溃缓冲区未发现记录。SDK 36、NDK 27.1.12297006 和 WHPX 加速均已就绪。
- 验证范围：浏览器交互测试使用显式演示行情；Android 模拟器使用公开源真实行情，部分数据为延迟、日度或休市旧报价，保留源时间。小程序开发者工具、VS Code 扩展宿主和 Android ARM 真机仍需分别验收。正式 release 包尚未构建或签名。
- 后续衔接：继续小程序、VS Code 及 Android ARM 真机验收；仅在明确要求时编译或打包其他 APK。部署、跨设备同步、图表和提醒尚未实现。

## 标的管理

指数与个股监控均支持添加、编辑和删除，配置保存在各端本机。

浏览器和 Android 可在「设置 → 标的显示大小」选择「大号」或「小号」，立即生效并在本机保存，指数和个股共用此选项。默认大号保留原布局；小号缩小字号和间距，并收起指数说明文字，保留原名称、报价、涨跌、来源及更新时间。

「设置 → 外观主题」支持「暗色 / 亮色 / 跟随系统」，默认跟随系统，并在本机记住选择。跟随模式会响应系统主题变化；手动选择的主题保持固定。指数、个股、编辑框和状态栏一起切换，浏览器预览的背景和控件配色同步适配。切换主题不重置编辑内容或自选，不改变报价及源时间。

浏览器和 Android 的设置不再包含行情服务地址或连接按钮。服务地址由 `apps/android/src/config.ts` 统一配置，浏览器使用当前预览服务，Android 开发默认连接模拟器宿主机。旧配置中的地址会被忽略，自选和显示大小保留；仅恢复与当前服务地址一致的报价缓存。

- 指数：点击「添加标的」，从本端支持的行情目录选择（Android、浏览器、VS Code 为 18 项，微信为 14 项）；卡片上的「编辑」可修改显示名，或替换为尚未添加的目录标的。删除会从监控列表移除，也可重新添加。已有用户保留本端支持的条目及关注选择；删除到空列表后再次打开仍为空。
- 个股：可输入美股或港股代码和可选显示名，或展开「备选标的」，按美股/港股分组一键添加，已添加的选项会禁用。备选包含苹果、微软、英伟达、特斯拉、亚马逊、谷歌 A 类、Meta、伯克希尔 B 类、AMD、奈飞，以及腾讯、阿里、美团、小米、京东、快手、比亚迪、中国移动、友邦保险、香港交易所。港股输入 `700`、`00700`、`0700.HK` 均规范为 `0700.HK`，不与美股代码混淆。点击「编辑」后修改代码/显示名并保存，也可取消。更换代码保留列表顺序，清理旧代码的缓存与名称；重复代码不允许保存。显示名留空恢复行情名称。
- 显示名不会改变原始标的、市场、计价币种、精度或报价时间。页面同时保留原名称/代码信息，修改代码后不会将旧标的的报价搬给新标的。
- VS Code：侧栏标题栏可添加标的，条目菜单可编辑/删除；命令面板也提供对应命令。各端配置尚不跨设备同步。

原有默认 12 项：VIX、CNN 恐惧贪婪、纳斯达克 100 期货、BTC、比特币恐惧贪婪、黄金期货、美元指数、WTI 原油期货、30 年美债收益率、HKD/CNY、USDT/RMB、USDC/RMB。新增 6 项备选：恒生指数、恒生科技指数、恒生中国企业指数、标普 500、道琼斯工业指数、纳斯达克综合指数，均为现货指数，单位为点。

## 项目结构

```text
apps/
  android/                 React Native Android 项目
  browser/                 复用 Android 页面和核心的本地浏览器预览
  wechat/                  原生微信小程序
  vscode/                  VS Code 侧栏和状态栏插件
packages/
  core/                    无平台依赖的 TypeScript 指数模型、校验、显示和合并逻辑
services/
  market-api/              独立 Node 行情服务与数据源适配器
scripts/                   小程序核心同步、插件打包构建、静态检查
tests/                     核心、HTTP 服务与客户端集成测试
```

```mermaid
flowchart TD
  Providers[行情数据源适配器] --> API[独立 Market API]
  API --> Android[Android]
  API --> WeChat[微信小程序]
  API --> VSCode[VS Code 插件]
  Core[共享指数核心] -.-> API
  Core -.-> Android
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

`check` 构建共享核心、行情服务和插件，检查 Android TypeScript，并验证小程序 JS/JSON。不会构建 APK。首次安装或修改核心后，需要运行 `npm.cmd run build`，让三个客户端取得共享核心的最新版本。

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

个股开发适配器取 Yahoo 的美股普通股报价（含美股上市 ADR）或港股普通股报价。美股只接受受支持的美国交易所、`EQUITY` 类型和 USD 币种；港股只接受 `HKG` 交易所、`EQUITY` 类型和 HKD 币种，缓存键分别为 `US:AAPL`、`HK:0700.HK`，美股价格保留两位小数、港股三位小数，不混入盘前盘后价格。当前不包含 ETF、A 股、历史图表和价格提醒。数据源可能限流或延迟，休市后旧报价按源时间显示。`MARKET_PROVIDER=cpg` 目前仅支持原指数接口，未接个股私有源。

可以把 `.env.example` 复制为 `.env` 修改端口和来源。`.env` 不进入 Git。

- `MARKET_PROVIDER=development`：独立采集公开源，不依赖原 CPG App。迁入腾讯、新浪、CoinGecko、Yahoo、CNN、Alternative.me。各源可达性不同，缺失项保持空白，不用其他品种冒充。
- `MARKET_PROVIDER=demo`：显式演示数据，三端都会显示“演示”。用于无网络的界面联调。
- `MARKET_PROVIDER=cpg`：可选的私有过渡适配器；仅在服务器 `.env` 中配置 `CPG_INDEX_URL` 和 `CPG_READ_KEY`。不会把原服务密钥下发给客户端，不接入交易接口。

该服务当前用于本地开发，尚无公众用户认证、商业行情授权、收费、限流和生产部署配置。面向公众开放前需要接入有对应展示与分发权的数据源及用户体系。开发源的可调用性不代表商业授权。

## 浏览器预览

```powershell
npm.cmd run start:browser
```

打开 `http://127.0.0.1:4173`。预览直接复用 Android 的 `App.tsx`，支持关注切换、只看关注、刷新和设置，浏览器本地保存配置。页面以手机宽度展示，修改源码后刷新浏览器即可查看。它用于界面预览，原生手势、安全区和系统集成仍需真机验证。

切换「个股」后输入美股/港股代码添加自选，也可展开「备选标的」按市场选择。初始自选为空，不自动添加。演示模式为 20 只目录股票提供显式虚拟数值；其他代码显示“暂无演示数据”，不会编造股票信息。美股与港股合计最多关注 20 只，点击卡片上的「删除」移除自选。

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
# 终端一：启动独立行情服务
npm.cmd run dev:api
# 终端二：启动 Metro
npm.cmd run start:android
```

只有明确准备运行到设备时才执行 `npm.cmd run run:android`，它会编译并安装 debug 应用。没有配置正式发布签名，release 不会使用模板 debug 密钥签名。

本次在用户要求后，已用以下命令为当前 x86_64 模拟器构建调试 APK：

```powershell
cd apps/android/android
.\gradlew.bat :app:assembleDebug "-PreactNativeArchitectures=x86_64" --console=plain --max-workers=4
```

构建产物为 `apps/android/android/app/build/outputs/apk/debug/app-debug.apk`，另复制到 `output/market-monitor-debug-x86_64.apk` 便于本机预览；约 33MB，均不进入 Git。此包仅含 x86_64 原生库，使用项目模板 debug 签名，运行时依赖 Metro 提供 JS，并依赖行情服务；不能作为 ARM 手机安装包或独立正式发布包使用。

已在 `MarketMonitor_API36` 安装并启动 `com.marketmonitor/.MainActivity`。实际检查了指数/个股页面及真实报价、卡片大号与小号切换（VIX 卡片高度约 445px / 265px）、强制停止后重新打开恢复小号设置和 AAPL 自选、从后台回到前台。Android 崩溃缓冲区未发现记录。未进行 ARM 真机、离线启动、长时间后台运行或正式发布验收。

模拟器默认行情地址为 `http://10.0.2.2:8787`。Android 的地址在 `apps/android/src/config.ts` 配置，不要求用户手填。真机通过局域网联调时，在服务 `.env` 中将 `HOST` 设为电脑局域网 IP，并相应修改该配置中的原生地址；通过 USB 联调时可配置为 `http://127.0.0.1:8787`，并用 `adb reverse tcp:8787 tcp:8787` 转发。正式发布前需在应用配置中设置已部署的 HTTPS 服务地址。HTTP 仅供 debug 局域网开发，release 禁止明文请求。

本机 USB 真机联调前，在运行 Android 命令的 PowerShell 中设置 `$env:ANDROID_HOME='D:\Android\Sdk'`，并将 `$env:Path="$env:ANDROID_HOME\platform-tools;$env:Path"` 加入当前终端的工具路径。连接并由用户在手机上允许 USB 调试后，用 `adb devices` 确认状态为 `device`；如有多台设备，后续命令用 `adb -s <设备序列号>` 指定目标。可分别执行 `adb reverse tcp:8081 tcp:8081` 和 `adb reverse tcp:8787 tcp:8787` 转发 Metro 与行情服务，并将上述原生地址配置为 `http://127.0.0.1:8787`。只有明确要求运行到设备时才执行上述 `run:android` 编译安装步骤。

支持：全部/仅关注、点击切换关注、手动/下拉刷新、前台定时刷新、切回前台刷新、本地设置与最近快照、逐项数据时间和过期标记。此阶段不含 Android 桌面小组件、后台提醒或历史图表。

## 微信小程序

微信端不展示 BTC、比特币恐惧贪婪、USDT/RMB、USDC/RMB；首页默认 8 项、添加/编辑目录提供 14 项。加载时会迁移旧自选并清理微信本地缓存，收到完整行情响应时也只保留微信允许展示的条目。Android、浏览器、VS Code 及共享 API 继续提供完整目录，微信限制位于自己的适配层。

```powershell
npm.cmd run prepare:wechat
```

微信开发者工具导入 `apps/wechat`。默认 `touristappid` 用于建立工程；真机预览、上传和发布应在本地配置自己的 AppID。页面设置默认连接 `http://127.0.0.1:8787`，用于电脑上的开发者工具联调。本地 HTTP 调试需要在开发者工具的本地设置中允许跳过域名/HTTPS 校验；这不适用于线上发布。真机需要可达的地址。

上线时必须换为自己的 HTTPS 行情服务地址并配置 request 合法域名。页面使用 `wx.request`，不会把手机侧的免费源请求逻辑复制到小程序。支持关注选择、本地缓存、定时/手动/下拉刷新、前后台生命周期。

## VS Code

运行 `npm.cmd run build` 后，用 VS Code 单独打开 `apps/vscode`，按 F5 启动扩展开发宿主。

- 资源管理器中出现“指数监控”侧栏。
- 默认状态栏显示前三个关注指数。
- 命令面板提供刷新、选择关注指数、设置行情服务地址。
- 设置 `marketMonitor.statusBarItems` 可调整状态栏条目数量。
- 每端的关注配置目前各自保存在本地；没有跨端账号同步。

插件构建时将共享核心打入 `dist/extension.js`，不依赖扩展安装目录外的 workspace 包。本轮没有打 VSIX 或发布 Marketplace。

## 数据口径与迁移范围

- `ndx` 保留原稳定键以兼容原接口，但显示明确为 **纳斯达克 100 期货**，不称为现货指数。
- VIX 仅取现货。美债收益率不使用债券期货价格替代。
- 情绪指标涨跌以“点”显示，普通行情涨跌以 `%` 显示；收益率本身也带 `%`。
- 汇率和稳定币保留四位小数；USDT、USDC 使用各自的人民币市场价。
- `ts` 为该条报价的源时间戳；腾讯、新浪文本源的日期与时间明确按 UTC+8 解析，不依赖服务器时区。缺少或无效的源时间不以接收时间补齐，客户端读缓存不会把时间刷新为现在。
- 原项目来源：`src/services/indexMonitor.ts`、`src/components/IndexMonitorSection.tsx`、`scripts/trades-store/app.py` 的指数行情部分。原目录、精度、单位和过期原则复用；账户、IBKR 合约解析、交易计划、通知、桌面小组件和设备签名依赖未迁入。
- 原 CPG 项目保持不变。本项目无已配置部署目标，当前只在本地开发和验证。
