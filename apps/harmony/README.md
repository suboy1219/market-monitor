# HarmonyOS NEXT 接入

本目录是原生 ArkTS / ArkUI / Stage 工程的第一阶段实现。最低兼容及当前目标 SDK 为 HarmonyOS 5.0.0（API 12），Hvigor 模型版本为 5.0.0。2026-12-01 已使用 DevEco Studio 26.0.1.450 完成原生编译，并在 USB 连接的 HUAWEI MatePad Mini（API 26）上安装、启动调试版；尚未发布。API 12 的实际设备兼容性仍需另行验收，上架前也需检查目标 SDK 要求。

## 当前范围

- 指数首页复用完整 18 项目录，默认 12 项；设置内添加/移除，支持保存空列表。
- 原生 HTTP 直连公开 HTTPS 源，复用共享解析器和身份、单位校验；不依赖开发电脑服务。
- 手动刷新、每 60 秒前台刷新、返回前台刷新；退到后台取消请求，不开展后台轮询。
- Preferences 保存选择和最近报价；源日期/时间按 UTC+8 展示，偏旧报价和日度参考价明确标记。失败及较旧响应保留已有报价与源时间。
- 本地读取失败时保留原记录并显示重试；本地保存成功后才提交选择变更。

后续接入个股自选、历史走势图、主题，再分别实现鸿蒙桌面卡片和通知。Android 小组件、JobScheduler、Headless JS 和签名配置不适用于本工程；这些能力需要单独适配和设备验收。

## 共享逻辑边界

`src/market.ts` 是普通 TypeScript 边界层，调用 `packages/core` 与 `packages/public-market`。`scripts/prepare-harmony.cjs` 将其打成不依赖 Node 模块的 ES2020 JS 模块，并复制同次 TypeScript 生成的声明至 `entry/src/main/ets/generated/`；生成物不提交 Git。ArkTS 只引用明确的展示模型、字符串和网络回调，避免将共享核心的动态 TypeScript 直接改写成 ArkTS。

`PublicHttp.ets` 为每个请求创建独立 HTTP 实例，通过共享来源校验，只发公开源 GET 请求，保留新浪 Referer，按 GB18030 解码腾讯/新浪文本，其余使用 UTF-8。每请求上限 8 秒，每轮 18 秒；单轮截止时取消未完成请求，共享采集器仍可返回已经成功的部分数据。无有效数据则报错。销毁 HTTP 实例释放资源，后台取消后不会启动排队的备用源。

本阶段没有 API 密钥、交易接口、账号或跨设备同步。Android 已有配置不会自动迁移到鸿蒙。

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

`npm.cmd run check:harmony` 验证边界层 TypeScript、共享 JS 生成、工程 JSON 和依赖隔离。`node --test tests/harmony.test.cjs` 用真实字段布局的固定样例验证身份、单位、源时间、部分成功、失败保留和空列表恢复，并以 SDK 替身验证原生 HTTP 适配代码的解码、超时与资源释放；它不验证 ArkTS 编译及真实原生 API。

首次设备验收需要完成以下项目：

- DevEco 同步及完整 ArkTS 编译成功；启动入口、屏幕安全区、长列表和小屏布局正常。
- 真机网络加载真实报价；VIX 是现货、NQ 是连续期货、美债是收益率、情绪变化为点、USDT/USDC 为各自 CNY 参考价。源不可达时显示缺失，不能切演示数据。
- 添加/移除后重启恢复；移除全部后仍为空；断网重启恢复旧报价与源时间；本地读写失败不覆盖配置。
- 退到后台停止请求和定时器，返回前台刷新；部分数据源超时仍显示成功部分，无句柄泄漏或崩溃。
- 上述通过后再推进个股和历史；应用图标、名称、Bundle ID、目标 SDK、签名和发布材料在上架前确认。当前图标为开发占位图，尚未做发行设计。

本次真机已验证：签名构建和覆盖安装成功、应用启动正常，VIX/NQ/CNN/BTC 的真实行情及源时间可见；源失败会显示缺失提示，CNN 后续请求成功后可补齐；BTC 的较旧聚合快照继续按原时间标旧。修复 ArkUI `ForEach` 仅按标的键复用卡片导致的首次取数不更新问题，现按展示内容变化重建卡片。强制停止后重新打开可在刷新期间恢复缓存和原时间；移除 VIX 后重启仍保持移除，验收结束恢复原默认选择。未完成断网设备测试、读写故障注入、API 12 真机、竖屏及长时间前后台压力验收。

工程约定参考华为官方[构建配置](https://developer.huawei.com/consumer/en/doc/harmonyos-guides-V5/ide-hvigor-build-profile-V5/)、[ArkTS 语言边界](https://developer.huawei.com/consumer/en/doc/doccenter-getting-started/arkts-more-cases)、[HTTP API](https://developer.huawei.com/consumer/en/doc/doccenter-references/api/js-apis-http)和[Preferences API](https://developer.huawei.com/consumer/en/doc/doccenter-references/api/js-apis-data-preferences)。
