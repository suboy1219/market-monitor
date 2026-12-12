# s1219.cn 发布记录

2026-12-12 部署至 CPG 使用的香港 Linux 服务器，作为独立静态站点发布。

- 在线地址：<https://s1219.cn>
- 静态目录：`/var/www/market-monitor/current`，指向 `releases/7042fd999913b046`；仅五个静态文件，root:root 0644。
- 新增 Nginx 配置：`/etc/nginx/conf.d/market-monitor-s1219.conf`、`/etc/nginx/market-monitor/proxy.inc`。
- 行情：新域名的四个 GET API 转发到 Market Monitor 自己的 Cloudflare Worker，校验上游证书、IPv4 解析、不转发浏览器原始请求头。未使用 CPG 的行情、交易或账户后端。
- 新证书有效期至 2027-03-12；独立 ACME 目录和 `market-monitor-acme.timer` 已配置。专用续期服务实跑返回 success；因证书未到期，本轮没有执行续期或 reload hook。
- 服务器未安装 Node.js，也未运行应用后台进程。网页与 CPG 仍共享 Nginx 和服务器内核/网络；不是独立主机级别隔离。

验证：

- `npm run check`、165 项单元/契约测试通过；生产 bundle 在手机尺寸下无横向溢出、脚本或 CSP 错误。
- 公网 HTTPS 主页、manifest、18 项真实指数行情、美港股及个股历史接口返回 200；源时间和币种保持原样，未使用演示数据。
- `.env`、源码、CPG/交易路径返回 404，写请求返回 405。
- 安装前后原 Nginx 配置 SHA256 一致；既有服务 MainPID 一致；CPG 三个受保护页面未认证状态码保持 404。另验证 CPG 后端健康端点为 200，trades-store 服务 active。
- 本次成功发布的回归记录：`/var/tmp/market-monitor-check.8kJSnK`。

大陆实际 Wi-Fi/移动网络及 iPhone 添加主屏幕的真机结果仍须由用户验证；本记录不把开发电脑的连通性视为大陆所有网络的可达保证。后续只更新此独立静态部署包，不运行 CPG 的全仓库发布脚本。

## 2026-12-12：行情迁移至 /market/

按用户选择使用路径方式，在线行情地址变为 <https://s1219.cn/market/>；<https://s1219.cn/> 显示应用入口页，为其他应用保留路径。

- 发布版本：`/var/www/market-monitor/releases/aec3747f75522cd6`，入口页位于 `index.html`，五个行情资源位于 `market/`。原版本保留。
- `/market` 以 301 跳转到 `/market/` 并保留查询参数。行情页面、资源、健康检查和四个 API 均使用 `/market/` 前缀；向独立 Worker 发送请求时移除固定前缀并保留查询参数。
- 网页使用相对资源和 manifest URL，主屏幕应用的 id、start_url、scope 解析到 `/market/`。浏览器 API 地址随应用目录变化，Android 原生数据源身份保持不变。
- 同域名自选和主题设置保留；缓存按新 API 地址重新获取。旧的根网址主屏幕入口会打开应用目录，需要从 `/market/` 重新添加才能直接进入行情。
- 沿用原 DNS 和有效证书，无新增域名或应用后台进程。仅平滑加载 Nginx，续期 timer 保持 active。

验证：`npm run check`、167 项单元/契约测试、16 项手机尺寸自选/历史浏览器测试通过。服务器本机临时 Nginx 验证入口、资源、跳转、真实指数/美港股/历史接口和拒绝规则通过，临时进程及尝试使用的 SSH 转发会话已关闭。正式发布后从开发电脑通过公网 HTTPS 重验，手机尺寸生产页面无脚本/CSP 错误或横向溢出；真实 18 项指数保留源时间，美港股保留 USD/HKD。浏览器端先在根网址写入已有格式的 VIX 自选和深色主题，再经入口进入 `/market/` 并刷新，设置保持不变。

发布前后原 Nginx 文件 SHA256、既有服务 MainPID 和 CPG 三个受保护页面的未认证状态码一致；记录位于 `/var/tmp/market-monitor-check.AhFm1S`。大陆手机实际网络与 iPhone 主屏幕真机验证仍待用户执行。
