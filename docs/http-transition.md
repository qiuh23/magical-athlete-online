# 国内 HTTP 与 HTTPS 入口

正式游戏入口为 `https://athlete.magical-athlete-online.cn/`，大厅为 `https://magical-athlete-online.cn/`。PR 预览继续使用 `http://115.29.188.62:8080` 和 Cloudflare Worker `magical-athlete-preview`。

在主机上应用受审配置时，将生产 `server.env` 的 `PUBLIC_ORIGIN` 和 `PUBLIC_ORIGINS` 设为 `https://athlete.magical-athlete-online.cn`。已有环境可使用 [幂等配置升级](host-site-edition-upgrade.md) 重写 Origin 白名单，由后续正式发布使配置生效。

- 用 `deploy/nginx-http.conf.template` 渲染实例 IPv4 并替换旧的 `magical-athlete` Nginx 站点。裸 IP 的 TCP 80 请求应返回 410。
- 用 `scripts/prepare-lobby-https.mjs` 生成根域站点配置并替换 `magical-athlete-lobby`。HTTP 根域的常规请求应返回 301 并保留路径和查询参数，`/.well-known/acme-challenge/` 继续从 `/var/lib/letsencrypt` 提供续期文件。
- 通过 `nginx -t` 后重载 Nginx，核验裸 IP 的 410、根域的 301、两处正式 HTTPS、PR 预览及 `certbot renew --dry-run`。

浏览器身份按 Origin 存储。两个旧 HTTP 入口的身份不会自动迁入正式 HTTPS。
