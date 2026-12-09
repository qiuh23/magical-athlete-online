# 独立游戏大厅与国内 HTTPS

> **已迁移至独立仓库**：统一游戏大厅已拆出至独立仓库 [`qiuh23/game-lobby`](https://github.com/qiuh23/game-lobby) 维护并独立双端自动发布：
> - 国内站：`https://magical-athlete-online.cn/` 由阿里云 ECS Nginx 直接静态托管 `/var/www/game-lobby/current/public`（不再反代 `127.0.0.1:3000/lobby/`）。
> - 海外站：`https://game-lobby.qiuh23.workers.dev/` 由独立 Cloudflare Workers Static Assets 托管。
> - 旧链接兼容：本仓库 Worker 对 `/lobby` 与 `/lobby/*` 永久 `308` 重定向至 `https://game-lobby.qiuh23.workers.dev/` 并完整保留查询参数。

| 用途 | 国内 | 海外 |
| --- | --- | --- |
| 大厅 | https://magical-athlete-online.cn/ | https://game-lobby.qiuh23.workers.dev/ |
| 运动会 | https://athlete.magical-athlete-online.cn/ | https://magical-athlete.qiuh23.workers.dev/ |
| 巫师牌 | https://wizard.magical-athlete-online.cn/ | https://wizard-friends.qiuh23.workers.dev/ |
| 卡坦岛 | https://catan.magical-athlete-online.cn/ | https://catan-friends.qiuh23.workers.dev/ |

其余双站独立策略见 [独立站点部署与验证](site-editions.md)；大厅构建、Nginx 静态模板与自动发布维护请前往 `qiuh23/game-lobby`。
