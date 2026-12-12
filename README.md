# Market Monitor · 市场监控

[中文](README.md) · [English](README.en.md)

跨平台行情监控工具，在 Android、Windows、VS Code、HarmonyOS NEXT、微信小程序和浏览器中查看市场指标及美股、港股自选。各端共享独立的行情核心、标的定义和源时间校验规则，配置与缓存分别保存在本机。

## 下载与平台状态

各平台独立编号和发布。请按平台选择文件；源码预览版需要开发工具和本地配置，不能直接作为应用安装。GitHub release 与应用商店上架是不同的发布渠道。

| 平台 | 版本 / 发布入口 | 交付内容与要求 |
| --- | --- | --- |
| Android | [0.1.16](https://github.com/suboy1219/market-monitor/releases/tag/android-v0.1.16) | 签名 ARM64 APK，Android 7.0+；支持历史、价格提醒与桌面组件 |
| Windows | [0.1.1 预览版](https://github.com/suboy1219/market-monitor/releases/tag/windows-v0.1.1) | x64 便携 EXE；置顶、托盘、贴边收起及三种主题；未做数字签名 |
| VS Code | [0.2.2](https://github.com/suboy1219/market-monitor/releases/tag/vscode-v0.2.2) · [Marketplace](https://marketplace.visualstudio.com/items?itemName=hkle.market-monitor-vscode) | VSIX；VS Code 1.95+，Windows / macOS / Linux 桌面版 |
| HarmonyOS NEXT | [0.1.0 源码预览版](https://github.com/suboy1219/market-monitor/releases/tag/harmony-v0.1.0-preview) | ArkTS / ArkUI 工程；需 DevEco Studio 和自己的签名，未提供通用安装 HAP |
| 微信小程序 | [0.1.0 源码预览版](https://github.com/suboy1219/market-monitor/releases/tag/wechat-v0.1.0-preview) | 开发者工具工程；需自己的 AppID、HTTPS 行情服务和合法请求域名，未上架 |
| 浏览器 | [在线网页版](https://s1219.cn/market/) · [0.1.1 源码预览版](https://github.com/suboy1219/market-monitor/releases/tag/browser-v0.1.1-preview) | 线上提供公开真实行情，可添加到 iPhone 主屏幕；本地预览需 Node.js 22+，默认显式演示数据 |

安装包和源码附件均提供 `SHA256SUMS.txt`。源码预览附件保留完整仓库结构及共享依赖源码，按对应平台步骤运行。

## 主要功能

- 指数与个股分开管理，支持美股 / 港股代码、自选列表、别名及本地缓存；推荐美股七姐妹。
- 手动和定时刷新，显示报价来源、原始时间及偏旧状态；失败或较旧响应保留原报价及源时间。
- Android、Windows、VS Code 和鸿蒙显示刷新倒计时，每轮结束后等待 60 秒再请求；界面计时不代表上游每秒更新。
- Android、VS Code 和浏览器预览提供历史曲线、逐日记录及历史缓存；Android 和 VS Code 提供本机目标价提醒。
- 美股和港股显示盘前 / 盘中 / 盘后 / 夜盘 / 休市等时段参考；个股价格会单独标记盘前报价、盘后报价或常规时段报价，盘前盘后涨跌以最近常规收盘价为基准。延长时段报价不可用时保留常规报价并提示，不把响应时间伪装成行情时间。
- Android、VS Code 和浏览器预览的“设置 → 版本与帮助”显示当前版本；每次启动后首次打开设置自动检查 GitHub 正式版本，也可手动重试。按平台独立比较版本，发现更新后前往对应发布页；“帮助”打开项目 GitHub 主页。网络失败会明确提示，不会误报为最新版本。
- 各端配置独立保存，暂不跨设备自动同步。功能范围按平台有所不同，界面目前主要使用中文。

## Android

下载 `market-monitor-0.1.16-arm64-release.apk`。包名为 `com.marketmonitor`，最低 Android 7.0，内置应用脚本，无需 Metro 或电脑行情服务。相同发布签名可覆盖安装并保留本地数据。

支持指数 / 个股自选、排序与别名、明暗主题、历史图表、紧凑目标价提醒弹窗，以及最多 6 个标的的可调整大小桌面组件。应用和组件显示报价源时间，失败保留原值。

提醒按严格大于 / 小于阈值触发一次，价格回到条件外后重新布防。普通报价超过 15 分钟、情绪指标和日度参考超过 36 小时不触发。组件持续刷新使用用户可见的前台服务，停止后回到约 15 分钟的省电调度。系统休眠、网络、后台限制和强行停止可能延迟检查，短暂穿越阈值可能错过。

```sh
npm run check:android
npm run start:android
```

`check:android` 检查 JS bundle，不生成 APK。原生开发需要 JDK 17、Android SDK 36、Build Tools 36.0.0 和 NDK 27.1.12297006。正式构建需自行配置仓库外的签名密钥，仓库不分发签名凭据。

ADB 覆盖更新应指定设备和主用户，避免分身用户重复安装：

```sh
adb -s <serial> install --user 0 -r market-monitor-0.1.16-arm64-release.apk
adb -s <serial> shell pm list users
adb -s <serial> shell pm list packages --user 0 com.marketmonitor
```

安装后按现场用户 ID 检查分身用户的包状态，不卸载主用户应用或删除用户配置。

## Windows

直接运行 `Market-Monitor-0.1.1-win-x64.exe`，无需 Node.js。默认 360 × 600 窗口，支持指数 / 个股、自选管理、缓存和刷新倒计时。

- 拖动顶部标题区域移动；靠近屏幕左右工作区边缘松手后收起为窄条，移入展开，移开后再次收起。
- 支持置顶、收至系统托盘、双击托盘恢复及设置中取消贴边。
- 可选择暗色、亮色和跟随系统，保存选择并实时响应 Windows 外观变化。
- 自选、缓存、主题和窗口配置保存在当前用户 AppData。暂不提供历史、价格提醒、开机启动或自动升级。

```sh
npm run start:windows
npm run package:windows
node scripts/test-windows.cjs --packaged
```

便携文件生成于 `output/windows/`。运行 `win-unpacked/Market Monitor.exe` 时需保留整个 `win-unpacked` 文件夹。

## VS Code

```sh
code --install-extension hkle.market-monitor-vscode
```

也可下载 VSIX，通过「扩展：从 VSIX 安装」安装。点击活动栏图标，或运行 `Market Monitor: 打开市场监控`，查看完整面板。

提供行情侧栏、逐项勾选的状态栏报价、自选与排序、主题、历史和价格通知。默认直连公开 HTTPS 源，退出 VS Code 后停止检查；不支持 `vscode.dev`。完整中英文指引见 [VS Code README](apps/vscode/README.md)。

```sh
npm run package:vscode
code --install-extension output/market-monitor-vscode-0.2.2.vsix --force
```

## HarmonyOS NEXT

原生 ArkTS / ArkUI / Stage 工程，最低及目标 SDK 配置为 HarmonyOS 5.0.0（API 12）。支持指数与美港股自选、长按排序、明暗主题、本地保存、公开 HTTPS 行情及倒计时。宽横屏使用左右两栏，窄窗口切换标签页；应用在前台时保持屏幕常亮，退到后台后恢复系统自动熄屏规则，并停止请求和计时。暂不提供历史、桌面卡片或通知。

已有 MatePad 真机开发验证，API 12 设备兼容性及其他设备形态仍需验证。release 提供源码，不分发绑定开发设备的调试签名包。

```sh
npm run prepare:harmony
npm run check:harmony
```

然后用 DevEco Studio 打开 `apps/harmony`，配置自己的签名并原生编译。上述命令只生成共享模块和执行静态检查，不编译 HAP。详见 [鸿蒙开发说明](apps/harmony/README.md)。

## 微信小程序

```sh
npm run prepare:wechat
npm run dev:api
```

用微信开发者工具导入 `apps/wechat`。`touristappid` 仅用于工程预览；真机预览和发布需要自己的 AppID。开发工具可连接本机行情服务，线上必须配置可达的 HTTPS 服务及 request 合法域名。

支持指数与美港股自选、本地保存、手动 / 下拉 / 前台定时刷新。微信提供 14 项指标、默认 8 项，排除 BTC、加密情绪、USDT 和 USDC，并过滤相关旧缓存。通过 `wx.request` 使用 Market API；GitHub 源码 release 不等于已发布的小程序。

## 浏览器预览

在线使用：[https://s1219.cn/market/](https://s1219.cn/market/)。iPhone 用 Safari 打开后选择“分享 → 添加到主屏幕”。网页与 CPG 使用不同域名和静态目录；行情 API 经本域名转发到独立公开行情服务，不接入 CPG 的交易或账户接口。

已有 Linux/Nginx 服务器时，可以部署行情的五个生产静态文件和域名入口页，通过专用域名转发到独立公开行情 API；服务器不需要安装 Node.js，且部署脚本不修改既有站点。`s1219.cn/` 保留为应用入口，行情页面、资源和接口均位于 `/market/` 下，方便以后添加其他应用路径。独立目录、访问限制、CPG 回归检查和发布流程见 [独立静态站点说明](deploy/static-site/README.md)。

需要在 iPhone 或其他设备在线访问时，可将网页与公开行情 API 一起部署到 Cloudflare Workers 免费套餐，再用 Safari 添加到主屏幕。无需 Apple 开发者会员；生产构建、授权、部署及限制见 [Cloudflare 网页版说明](apps/cloudflare/README.md)。当前仓库提供部署配置，实际在线地址以自己账号的部署结果为准。

```sh
npm run start:browser
```

打开 `http://127.0.0.1:4173`。预览复用移动端界面，内置同源 Market API，默认显式演示模式。查看公开行情时先设置 `MARKET_PROVIDER=development`，PowerShell 示例：

```powershell
$env:MARKET_PROVIDER='development'
npm.cmd run start:browser
```

仅监听本机。原生组件、手势和系统通知需在相应平台验证，未提供公共在线站点。

## 数据口径

- VIX 为现货；纳斯达克 100 期货为 NQ 连续期货，与现货 NDX 不同。
- 30 年美债显示收益率及 `%` 单位，不使用债券期货价格替代。
- 情绪变化以「点」计，普通行情涨跌以百分比显示。
- 美股 / 港股保留 USD / HKD；USDT、USDC 各用自身的 CNY 价格，日度参考标注非实时。
- 保留每条报价的来源时间；缺失时间不以收到时间补齐，失败和旧响应不刷新缓存时间。

公开来源包括腾讯、新浪、Yahoo Finance、Cboe、CNN、Alternative.me 及多个加密行情来源，具体以界面为准。网络、上游限制、交易时段和日度发布影响可用性。行情与提醒仅供信息参考。

## 源码开发与验证

需要 Node.js 22+，在仓库根目录执行：

```sh
npm ci
npm run check
npm test
```

`check` 包含共享包、API、浏览器、VS Code、Android 类型检查，以及微信、鸿蒙和 Windows 检查，不生成 Android APK 或鸿蒙 HAP。浏览器交互测试使用 `npm run test:browser`。

| 目录 | 内容 |
| --- | --- |
| `packages/core` | 平台无关的标的、单位、快照校验、自选与缓存合并 |
| `packages/public-market` | 无凭据的公开 HTTPS 行情与历史适配器 |
| `services/market-api` | 小程序、自定义服务模式与本地预览使用的 Market API |
| `apps/android` / `apps/windows` / `apps/vscode` | 可安装客户端 |
| `apps/harmony` / `apps/wechat` / `apps/browser` | 鸿蒙原生工程、小程序与浏览器预览 |

本地 API 使用 `npm run dev:api`，默认 `http://127.0.0.1:8787`。`MARKET_PROVIDER=development` 请求公开源，`demo` 返回显式演示数据，基本配置见 `.env.example`。接口包括 `/health`、`/v1/indices`、`/v1/stocks?symbols=AAPL,0700.HK` 和 `/v1/history?kind=index&id=vix&range=6mo`。

客户端和共享包不包含券商凭据、交易接口或私人账户数据。不要提交密钥、证书、`.env`、设备授权、构建产物或 `node_modules`。

问题反馈请提交至 [GitHub Issues](https://github.com/suboy1219/market-monitor/issues)，注明平台、版本、标的和复现步骤。
