# Cloudflare 网页版

网页与公开行情 API 部署在同一个 Worker。只使用静态资源和 Cache API，不需要数据库、KV、R2、自定义域名或付费套餐。部署会发布公共网站，不上传设备中的自选、缓存、私人账户数据或凭据。

## 首次部署

在仓库根目录使用 Node.js 22+：

```sh
npm ci
npm run check
npm test
npx wrangler login --scopes account:read user:read workers_scripts:write
npm run deploy:cloudflare
```

登录时由账号持有人在 Cloudflare 官方页面确认授权。凭据由 Wrangler 在仓库外管理，不要复制到源码、聊天或网页。保持 Workers Free 套餐，不启用付费资源。

部署命令会自动执行生产构建。首次发布可能需要注册免费的 workers.dev 子域名；按命令提示完成。最终访问地址以部署输出为准，例如 `https://market-monitor.<子域名>.workers.dev`。如果已有同名 Worker，先修改根目录 `wrangler.jsonc` 的 `name`，避免覆盖无关应用。

大陆网络访问限制：`workers.dev` 默认域名存在封锁记录，不能作为大陆免 VPN 可用性的保证（[独立连通性测试](https://en.greatfire.org/Workers.dev)）。在代理网络中验证成功不代表大陆直连成功。更换到 `pages.dev` 也不能保证稳定直连；如使用已有自定义域名，仍须用实际大陆网络验证。不要将本方案标记为已验证的大陆直连服务。

也可以连接 Git 仓库，在 Cloudflare Workers Builds 中设置仓库根目录为项目根目录，构建命令为 `npm run build:cloudflare`，部署命令为 `npx wrangler deploy`。只推送源码，不提交 `output/` 或授权文件。

## iPhone

用 Safari 打开部署地址，选择“分享 → 添加到主屏幕”；若有“作为 Web App 打开”选项，请启用。支持独立窗口、桌面图标和安全区域。首次请在实际使用的 Wi-Fi 和移动网络测试默认域名及行情可用性。

自选、设置与行情缓存保存在当前浏览器/主屏幕应用的本机存储中，不上传到云端；不同浏览器或安装方式可能使用不同存储。页面需要联网加载，未提供离线应用壳、后台行情轮询、系统价格提醒或原生桌面组件。前台刷新不意味着上游每秒更新。

## 验证和限制

```sh
npm run check:cloudflare
npm run dev:cloudflare
```

`check:cloudflare` 检查类型并执行部署预检，不发布到云端。`dev:cloudflare` 使用本地 Workers 运行时和真实公开行情源。与默认使用演示数据的 `start:browser` 不同，云端入口只连接共享包中列出的公开 HTTPS 源，不支持私有 CPG 适配器或任意 URL 代理。

指数和个股每个缓存键最多每 60 秒请求一次上游，历史为 5 分钟；历史的 `refresh=1` 也遵守间隔。成功快照在当前边缘位置尽力缓存一天，缓存可能提前被逐出，不保证跨位置同步。并发请求合并；较旧报价不覆盖较新报价，失败保留已有快照及原始时间，冷启动无有效报价时返回 503。客户端自己的缓存仍按源时间合并。

免费额度及 CPU/子请求限制以 [Cloudflare 官方文档](https://developers.cloudflare.com/workers/platform/limits/) 为准。发布后需实际检查 `/health`、`/v1/indices`、美港股自选和历史；上游可能因地区或云端网络限制拒绝请求，不能以演示行情代替失败。若免费额度用尽，保持免费套餐并减少使用，不自动升级。
