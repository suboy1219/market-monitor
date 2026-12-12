# Market Monitor

[中文](README.md) · [English](README.en.md)

A cross-platform market monitor for Android, Windows, VS Code, HarmonyOS NEXT, WeChat Mini Programs and local browser previews. Follow market indicators and US / Hong Kong stocks using a shared, platform-independent core for instrument identity, units and source timestamp validation. Each client stores its own settings and caches locally.

## Downloads and platform status

Platforms have independent versions and releases. Choose the asset for your platform. Source previews require developer tools and configuration; they are not installable applications. GitHub releases and app store publication are separate distribution channels.

| Platform | Version / release | Distribution and requirements |
| --- | --- | --- |
| Android | [0.1.16](https://github.com/suboy1219/market-monitor/releases/tag/android-v0.1.16) | Signed ARM64 APK, Android 7.0+; history, price alerts and home screen widgets |
| Windows | [0.1.1 preview](https://github.com/suboy1219/market-monitor/releases/tag/windows-v0.1.1) | Portable x64 EXE; pinning, tray, edge collapse and three themes; unsigned |
| VS Code | [0.2.2](https://github.com/suboy1219/market-monitor/releases/tag/vscode-v0.2.2) · [Marketplace](https://marketplace.visualstudio.com/items?itemName=hkle.market-monitor-vscode) | VSIX for VS Code 1.95+ on Windows / macOS / Linux desktop |
| HarmonyOS NEXT | [0.1.0 source preview](https://github.com/suboy1219/market-monitor/releases/tag/harmony-v0.1.0-preview) | ArkTS / ArkUI project; requires DevEco Studio and your own signing; no generally installable HAP |
| WeChat Mini Program | [0.1.0 source preview](https://github.com/suboy1219/market-monitor/releases/tag/wechat-v0.1.0-preview) | Developer Tools project; requires your AppID, HTTPS market API and approved request domains; not listed in WeChat |
| Browser | [Live web app](https://s1219.cn/market/) · [0.1.1 source preview](https://github.com/suboy1219/market-monitor/releases/tag/browser-v0.1.1-preview) | Live public market data; supports adding to the iPhone Home Screen. Local preview requires Node.js 22+ and uses labeled demo data by default |

Binary and source assets include `SHA256SUMS.txt`. Source previews retain the full repository layout and shared dependency sources so you can follow the platform instructions below.

## Features

- Separate indicator and stock watchlists, US / Hong Kong symbols, aliases and local quote caches, with suggestions for the Magnificent Seven US stocks.
- Manual and scheduled refreshes with data sources, original timestamps and stale indicators. Failures and older responses retain existing quotes and source times.
- Android, Windows, VS Code and HarmonyOS display refresh countdowns and wait 60 seconds after each request cycle. This does not imply that upstream data changes every second.
- Android, VS Code and browser previews provide historical charts, daily records and history caches. Android and VS Code support local target price alerts.
- US and Hong Kong stocks show pre-market / regular / after-hours / overnight / closed session references. Each quote is labelled as pre-market, after-hours or regular-session, and extended-hours moves use the latest regular close as the baseline. If extended-hours data is unavailable, the regular quote is kept with an explicit notice instead of treating the response time as the quote time.
- In Android, VS Code and browser previews, **设置 → 版本与帮助** (Settings → Version and help) shows the installed version and checks GitHub stable releases the first time settings opens in a session. Manual checks are also available. Updates are compared within each platform and link to the matching release; Help opens the GitHub project. Failed checks show an error rather than reporting that the app is current.
- Settings are stored separately on each client without automatic cross-device sync. Features vary by platform. Interfaces currently use primarily Chinese labels.

## Android

Download `market-monitor-0.1.16-arm64-release.apk`. The package ID is `com.marketmonitor`, with Android 7.0 or later required. Scripts are bundled, so Metro and a market service on your computer are unnecessary. Updates signed with the same release certificate retain local data.

Features include indicator / stock watchlists, ordering and aliases, light / dark themes, history, compact target price dialogs and resizable home screen widgets for up to six instruments. The app and widgets show source timestamps and keep previous values when requests fail.

Alerts trigger once when a valid price is strictly above or below its threshold and rearm after the condition clears. Ordinary quotes older than 15 minutes, and sentiment or daily references older than 36 hours, do not trigger alerts. Continuous widget refresh uses a visible foreground service; stopping it returns to approximately 15-minute power-saving scheduling. Sleep, connectivity, background restrictions and force stopping can delay checks; brief threshold crossings may be missed.

```sh
npm run check:android
npm run start:android
```

`check:android` validates the JS bundle without producing an APK. Native development requires JDK 17, Android SDK 36, Build Tools 36.0.0 and NDK 27.1.12297006. Release builds require your own signing configuration outside version control. Signing credentials are not distributed.

Specify the device and primary user when updating with ADB to avoid duplicate installation in cloned app profiles:

```sh
adb -s <serial> install --user 0 -r market-monitor-0.1.16-arm64-release.apk
adb -s <serial> shell pm list users
adb -s <serial> shell pm list packages --user 0 com.marketmonitor
```

Check clone profile package state using the actual user IDs on the device. Do not uninstall the primary copy or delete a user profile.

## Windows

Run `Market-Monitor-0.1.1-win-x64.exe` directly; Node.js is not required. The default 360 × 600 window provides indicator / stock views, watchlist management, caches and refresh countdowns.

- Drag the header to move the widget. Release near a left or right work-area edge to collapse into a strip; hover to expand and move away to collapse again.
- Pin the window, minimize to the system tray, double-click the tray icon to restore, or undock through Settings.
- Choose dark, light or system appearance. The choice persists locally; system mode follows live Windows appearance changes.
- Watchlists, caches, theme and window settings live in the current user's AppData. History, price alerts, startup registration and automatic updates are not yet available.

```sh
npm run start:windows
npm run package:windows
node scripts/test-windows.cjs --packaged
```

Output is written to `output/windows/`. To run `win-unpacked/Market Monitor.exe`, retain the entire `win-unpacked` directory.

## VS Code

```sh
code --install-extension hkle.market-monitor-vscode
```

Alternatively, download the VSIX and use **Extensions: Install from VSIX**. Click the Activity Bar icon or run `Market Monitor: 打开市场监控` to open the full dashboard.

Features include a quote sidebar, individual status bar selections, watchlists and ordering, themes, history and price notifications. Public HTTPS sources are used by default. Checks stop when VS Code exits; `vscode.dev` is not supported. See the [bilingual extension README](apps/vscode/README.md) for full instructions.

```sh
npm run package:vscode
code --install-extension output/market-monitor-vscode-0.2.2.vsix --force
```

## HarmonyOS NEXT

A native ArkTS / ArkUI / Stage project configured for a minimum and target SDK of HarmonyOS 5.0.0 (API 12). It supports indicators and US / Hong Kong stocks, long-press ordering, light / dark themes, local persistence, public HTTPS sources and countdowns. Wide landscape windows use two columns; narrow windows use tabs. The window stays awake while the app is in the foreground, then releases the screen-on setting and stops requests and timers in the background. History, home screen cards and notifications are not yet available.

Development builds have been tested on a MatePad. API 12 device compatibility and other device configurations still require verification. The release provides source rather than a debug package signed for specific development devices.

```sh
npm run prepare:harmony
npm run check:harmony
```

Open `apps/harmony` in DevEco Studio, configure your own signing and build natively. These commands generate shared modules and run static checks; they do not compile a HAP. See the [HarmonyOS development notes](apps/harmony/README.md), currently in Chinese.

## WeChat Mini Program

```sh
npm run prepare:wechat
npm run dev:api
```

Import `apps/wechat` into WeChat Developer Tools. `touristappid` is for project previews; device previews and publication require your own AppID. Developer Tools can connect to the local API. Production requires an accessible HTTPS service and approved request domains.

Features include indicator / US / Hong Kong stock watchlists, local persistence, manual refresh, pull-to-refresh and foreground polling. The WeChat catalog offers 14 indicators with eight defaults, excluding BTC, crypto sentiment, USDT and USDC, including related legacy caches. It uses Market API through `wx.request`. A GitHub source release is not a published WeChat Mini Program.

## Browser preview

Use the live app at [https://s1219.cn/market/](https://s1219.cn/market/). On iPhone, open it in Safari and choose Share → Add to Home Screen. This site uses a separate domain and static directory from CPG; same-origin API requests are forwarded to an independent public market service, with no access to CPG trading or account endpoints.

On an existing Linux/Nginx server, deploy the five market app assets and a domain landing page, and proxy only the standalone public market API. No server-side Node.js installation is needed. The domain root `s1219.cn/` is an application directory; the market app, assets and API live under `/market/`, leaving other paths available for future apps. See the [isolated static-site deployment guide](deploy/static-site/README.md) for the configuration, access restrictions and checks that existing CPG sites remain unchanged.

For online access from an iPhone or another device, deploy the web app and public market API together on Cloudflare Workers Free, then add the URL to the iPhone Home Screen from Safari. No Apple Developer membership is needed. See the [Cloudflare deployment guide](apps/cloudflare/README.md) for setup, validation and limitations; the live URL is assigned by your own deployment.

```sh
npm run start:browser
```

Open `http://127.0.0.1:4173`. The preview reuses the mobile interface and includes a same-origin Market API. It defaults to explicitly labeled demo data. To use public sources, set `MARKET_PROVIDER=development` first; in PowerShell:

```powershell
$env:MARKET_PROVIDER='development'
npm.cmd run start:browser
```

The preview listens only on the local machine. Native widgets, gestures and system notifications require verification on the relevant platforms. No public website is deployed.

## Instrument definitions and data

- VIX is the spot index. Nasdaq 100 futures use continuous NQ futures and differ from spot NDX.
- The 30-year US Treasury value is a yield displayed with `%`; bond futures prices are not substituted.
- Sentiment changes use points; ordinary quote changes use percentages.
- US / Hong Kong stocks retain USD / HKD. USDT and USDC use their own CNY prices, with daily references labeled as non-real-time.
- Each quote retains its source timestamp. Missing times are not replaced with receipt times; failures and older responses do not make caches appear newly updated.

Public sources include Tencent, Sina, Yahoo Finance, Cboe, CNN, Alternative.me and multiple crypto sources; refer to the interface for the actual source. Network conditions, upstream limits, trading sessions and daily publication affect availability. Quotes and alerts are for information only.

## Source development and verification

Use Node.js 22 or later. From the repository root:

```sh
npm ci
npm run check
npm test
```

`check` covers shared packages, API, browser, VS Code, Android types, and WeChat, HarmonyOS and Windows checks. It does not build Android APKs or HarmonyOS HAPs. Use `npm run test:browser` for browser interaction tests.

| Directory | Contents |
| --- | --- |
| `packages/core` | Platform-independent instruments, units, snapshot validation, watchlists and cache merging |
| `packages/public-market` | Credential-free public HTTPS quote and history adapters |
| `services/market-api` | Market API for WeChat, custom service mode and local previews |
| `apps/android` / `apps/windows` / `apps/vscode` | Installable clients |
| `apps/harmony` / `apps/wechat` / `apps/browser` | Native HarmonyOS project, Mini Program and browser preview |

Start the local API with `npm run dev:api`, at `http://127.0.0.1:8787` by default. `MARKET_PROVIDER=development` uses public sources; `demo` serves labeled sample data. Basic configuration is available in `.env.example`. Endpoints include `/health`, `/v1/indices`, `/v1/stocks?symbols=AAPL,0700.HK` and `/v1/history?kind=index&id=vix&range=6mo`.

Clients and shared packages contain no broker credentials, trading APIs or private account data. Do not commit keys, certificates, `.env`, device authorization, build outputs or `node_modules`.

Report issues through [GitHub Issues](https://github.com/suboy1219/market-monitor/issues), including platform, version, instrument and reproduction steps.
