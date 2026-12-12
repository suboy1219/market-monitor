# 独立静态站点：s1219.cn

本项目与 CPG 只共享现有服务器及 Nginx。行情网页的五个静态文件放在 `/var/www/market-monitor/releases/<摘要>/market/`，另有一份域名入口页 `index.html`，由 `current` 符号链接切换版本。服务器不安装 Node.js、npm 或第三方依赖，不新增应用进程，不读取 CPG 数据或配置凭据。

手机访问 `https://s1219.cn/market/`；`/market` 自动补上末尾斜杠。`https://s1219.cn/` 是应用入口页，之后的应用可以使用其他路径。页面资源、主屏幕应用范围、`/market/health` 和四个 `/market/v1/*` 公开行情接口均限定在 `/market/` 下；代理仅移除固定的 `/market` 前缀，保留查询参数，再请求本项目独立的 Cloudflare Worker。代理验证上游 HTTPS 证书，不转发浏览器 Cookie、Authorization 或其他原始请求头。手机不直接连接 workers.dev；服务器需要能访问该上游。该架构仍依赖 Worker 的免费额度及可用性，未部署本机行情后端。

同域名的浏览器自选和设置保留；报价缓存会按新的 API 路径重新获取，不把旧源时间更新为当前时间。原来添加到 iPhone 主屏幕的根网址会打开入口页；需要直接打开行情时，从 `/market/` 重新添加。不同路径共享同一个浏览器源，不构成安全隔离边界。以后增加应用时使用各自的资源与 API 路径、独立的存储键，并在 `portal.html` 中增加入口及 Nginx 中增加明确的路由；无需增加 DNS 记录或证书域名。

## 隔离边界

- 新增配置仅为 `/etc/nginx/conf.d/market-monitor-s1219.conf` 和 `/etc/nginx/market-monitor/proxy.inc`。不编辑 CPG 的虚拟主机、路由、认证、服务和防火墙。
- 新域名只开放入口页、`/market/` 静态文件白名单、`/market/health` 和四个公开行情 GET 接口。未知路径、源代码、交易接口及写请求被拒绝。接口配置访问速率、并发数和超时限制。
- 静态文件归 root 所有，权限 0644；没有上传或服务器写入接口。设置 CSP、禁止嵌入及敏感浏览器权限，行情与自选按当前浏览器的独立源保存。
- 复用现有网卡的 443 监听地址，保持 `127.0.0.1:443` 交易隧道不变。Nginx 只做语法检查和 graceful reload，不 restart。现有连接由旧 worker 正常处理完。
- 安装前后比较原 Nginx 配置校验和、CPG 三个网页状态码及既有服务 MainPID；失败时恢复本项目自己的配置和 current 链接。
- 同机仍共享网络、Nginx 进程和操作系统；这些措施降低干扰和暴露面，不构成独立主机级别的绝对隔离。
- 证书账户、私钥、日志及续期配置独立放在 `/etc/market-monitor-acme`、`/var/lib/market-monitor-acme` 和 `/var/log/market-monitor-acme`，权限 0700。原服务器 Certbot 存在全局 Python 依赖冲突，本项目通过 `python3 -I -S` 仅加载 Ubuntu 自带依赖，不修改系统 Python。专用 `market-monitor-acme.timer` 每日低优先级检查本域名证书，仅实际续期后校验并平滑加载 Nginx；它不续期或修改 CPG 证书。

## 构建、预检与发布

```sh
npm run build:static-site
npm run check
npm test
```

产物为 `output/static-site/`，包含静态文件、专用配置、安装脚本及 SHA256SUMS。不要上传整个仓库、`.env`、CPG 内容或 node_modules。

1. 通过 `scp` 上传产物到 `linux-server` 上一个新建的 `/tmp/market-monitor-*` 暂存目录。
2. 以 `svc-deploy` 运行 `python3 canary.py`，再用 `nginx -p <暂存目录>/ -c <暂存目录>/canary.conf` 在 127.0.0.1:19129 验证配置、真实行情及拒绝规则；不触碰运行中的 Nginx。
3. 使用 CPG 现有的 root-agent 解锁流程运行该暂存目录内的 `install.sh prepare`。该步骤只安装静态文件及独立 HTTP-01 验证入口，不公开明文应用。
4. 在阿里云 DNS 给 `s1219.cn` 添加 `@` 的 A 记录，指向已有服务器公网地址 `47.75.127.139`。仅在没有旧用途或冲突记录时操作；不修改 CPG 域名。
5. DNS 生效后通过 root-agent 运行 `install.sh publish`，用本项目独立 ACME 账户签发 s1219.cn 证书，校验配置后 graceful reload，并验证旧站状态。安装本域名专用证书续期 timer；不重启旧应用服务。
6. 从外部网络验证入口页、`/market/`、`/market` 跳转、四个 `/market/v1/*` API、HTTPS、源时间与拒绝规则，再使用 iPhone 的实际大陆 Wi-Fi/移动网络测试。在 `/market/` 中使用 Safari 分享 → 添加到主屏幕。

后续静态更新仍使用此独立部署包，不运行 CPG 的 deploy-eod 或任何全仓库同步。更新不需要修改 DNS。历史版本与校验记录保留在本项目目录及 `/var/tmp/market-monitor-check.*`，按需人工清理；不自动递归删除服务器目录。
