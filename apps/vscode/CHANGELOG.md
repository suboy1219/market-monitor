# 更新日志 · Changelog

## 0.2.2

### 中文

- 在“设置 → 版本与帮助”中显示当前版本，首次打开设置自动检查 GitHub 正式版本，也可手动检查。
- 按 VS Code 平台独立比较版本，发现更新后打开对应发布页；网络失败、超时及请求受限时显示提示并允许重试。
- 新增“帮助”项目主页入口和发布记录入口；通过扩展宿主打开项目链接并检查更新。

### English

- Show the current version under Settings → Version and help, with an automatic GitHub stable release check on first opening and manual retry.
- Compare VS Code versions independently and open the matching release page. Report network failures, timeouts and rate limits without incorrectly reporting that the extension is current.
- Add GitHub project help and release history links. Keep update requests and external link handling in the extension host.

## 0.2.1

### 中文

- 商店说明新增完整中英文双语文档与语言导航，涵盖安装、功能、行情口径、提醒、设置、存储和兼容性。
- 补充英文使用指引和中文界面标签对照，商店简介改为中英文。
- 更新本地安装包版本示例与仓库中的 Marketplace 安装说明。

### English

- Add complete Chinese and English Marketplace documentation with language navigation, covering installation, features, data definitions, alerts, settings, storage and compatibility.
- Include English usage instructions with Chinese interface label references and a bilingual Marketplace summary.
- Update local package version examples and Marketplace installation instructions in the repository.

## 0.2.0

### 中文

- 完整监控面板：指数与美港股自选、标的管理与排序、别名、明暗主题。
- 活动栏行情侧栏，逐项勾选指数和个股显示到状态栏，并保存选择。
- 手动刷新与每轮结束后 60 秒自动刷新，显示源时间和偏旧提示；请求失败保留原报价与源时间。
- 1 月、3 月、6 月和 1 年历史走势、逐日列表与本地缓存。
- 本机目标价提醒，通过 VS Code 通知显示；过滤过期、演示、重复和较旧源时间的报价。
- 以发布者 `hkle` 提供 Marketplace 安装包。

### English

- Full dashboard with market indicator and US/Hong Kong stock watchlists, instrument management, ordering, aliases, and light/dark themes.
- Activity Bar quote sidebar with persistent, individual status bar selections for indicators and stocks.
- Manual refresh and automatic refresh 60 seconds after each cycle, with source timestamps and stale data indicators; failed requests retain existing quotes and source timestamps.
- Historical charts for 1 month, 3 months, 6 months and 1 year, with daily records and local caching.
- Local target price alerts through VS Code notifications, filtering stale, demo, repeated and older observations.
- Marketplace package published under `hkle`.
