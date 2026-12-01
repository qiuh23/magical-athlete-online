---
name: 胡闹运动会 · 纸面嘉年华
description: 以角色和赛道为主体，用暖纸面、鲜明品牌色、自托管圆润海报字体和偏移硬阴影组织比赛信息。
colors:
  primary: '#f44735'
  text: '#25464c'
  muted: '#5b7268'
  paper: '#fffdf4'
  line: '#c0cbb7'
  accent: '#254de4'
  focus: '#254de4'
typography:
  body:
    fontFamily: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif
    fontSize: "14px"
    lineHeight: 1.5
  title:
    fontFamily: '"ZCOOL QingKe HuangYou", var(--ui-font)'
    fontSize: "32px"
    fontWeight: 400
rounded:
  control: 14px
  panel: 14px
  pill: 999px
spacing:
  base: 4px
  sm: 8px
  md: 16px
  lg: 24px
focus:
  width: 3px
  offset: 3px
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '#fffdf4'
    rounded: '{rounded.control}'
    padding: 12px 16px
---

# 胡闹运动会 · 纸面嘉年华

## Overview
角色与赛道是比赛画面的主体。界面延续温暖纸面 `#fffdf4`、深青墨色 `#25464c`、品牌黄/红/蓝/绿/粉和偏移硬阴影 `3px 4px 0 #25464c` 的「纸面嘉年华」桌游名片，同时承接「一起玩」家族的实体器物工艺、四层一屏首页、全局唯一左上归航芯片、实体牌券感房间码芯片、统一「轮到你了」信号与双频道通知队列。

## Colors
UI 语义色与场景美术装饰色严格两分：
- **正文与表面**：正文使用 `--ui-text`（`#25464c`），次级说明使用 `--ui-text-muted`（`#5b7268`），暖纸面使用 `--paper`（`#fffdf4`），浮层表面使用 `--ui-surface`（`rgba(255,253,244,.96)`）。
- **控件态与边框**：控件默认/悬停/激活分别为 `--ui-control`、`--ui-control-hover`、`--ui-control-active`；细分隔线 `--ui-border`，控件轮廓 `--ui-control-border`。
- **品牌色与语义强调**：品牌黄/红/蓝/绿/粉对应 `--brand-yellow`、`--brand-red`、`--brand-blue`、`--brand-green`、`--brand-pink`。唯一主操作按钮使用品牌红 `--brand-red` 配 `--paper` 文字与硬阴影；强调和焦点使用 `--ui-accent` / `--ui-focus`（`#254de4`）。排名金/银/铜使用 `--rank-gold`（`var(--ui-gold)`）、`--rank-silver`、`--rank-bronze`。
- **装饰色隔离**：3D 赛场材质、角色插画、灯光与粒子独立管理，不挪作按钮、焦点或报错语义色。

## Typography
- **正文与数字**：全局正文使用 `--ui-font`，全站启用 `font-variant-numeric: tabular-nums`。
- **自托管展示字体**：`--font-display` 升级为本地自托管轻量圆润海报字体子集 `"ZCOOL QingKe HuangYou", var(--ui-font)`（`public/fonts/zcool-qingke-huangyou-display.woff2` / `.woff`，SIL OFL 1.1，`font-display: swap`，搭配 `font-size-adjust: from-font` 稳定回退），覆盖主标题、倒计时、选手席位、浮动分数、骰子结果与排名奖牌。
- **辅助字体**：印刷牌面 `--font-print`（`Georgia, "Times New Roman", serif`）与规则阅读 `--font-reading`（`"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif`）。
- **字阶与字重**：显式声明 9 档 `--font-size-11` 至 `--font-size-32`（`11 / 12 / 13 / 14 / 16 / 18 / 20 / 24 / 32px`）与 5 档 `--font-weight-400` 至 `--font-weight-800`；桌面首页主标题支持 `clamp(32px, 5.2vw, 96px)`。

## Layout
- **四层一屏首页（零滚动直达）**：
  1. **常驻极简顶栏**：左侧 `[←]` 归航芯片置品牌前 + `胡闹运动会` + `国内站`/`海外站` 小字与连接状态点；右侧仅纯图标按钮（`玩法规则`、提示音、`设置`，线路检测与偏好收进设置弹窗）。
  2. **满屏微缩赛场**铺满顶栏下方。海报标题下的实时解说胶囊可打开焦点选手技能，舞台边缘提供换阵容与 2D / 3D 切换。
  3. **暖纸浮岛动作坞**在底部居中，最大宽度 440px，短横屏移至右侧。顶部一行紧凑昵称区（国内站固定词库 + 骰子图标换名；海外站可编辑输入），下方严格并排三格：`创建房间`（唯一主操作红底硬阴影）、`加入房间`、`单人练习`（弹窗内切换纯单人练习 / 人机对战 1–7 电脑）。
  4. **降级信息条**以单行暖纸胶囊停靠在动作坞下方，收容可恢复房间小字链接与默认收起的公开房间目录入口（展开后空态严格为 `暂无公开房间`）。
- **房间与局内「北-中-周-南」外壳**：左上 `[←]` 归航芯片在首页、候场、选秀、沉浸比赛与结算全程同一坐标可见；候场与沉浸比赛顶栏接入可点击复制房间码芯片；比赛菜单贴边独立滚动，不模糊整个赛场。
- **统一断点与视口阈值**：
  - 宽度 3 档：手机竖屏 `≤640px`、平板/窄桌面 `641–1024px`、宽桌面 `>1024px`。
  - 短横屏：`(orientation: landscape) and (max-height: 600px)`（首页转为左右双列一屏零滚动，比赛页压缩高度保证操作坞可达）。
  - JS 视口测量：`useRaceHudGeometry` 动态发布 `--race-hud-height` / `--race-camera-height` / `--race-minimap-bottom` / `--race-status-bottom`；`RoomChat` 通过 `visualViewport` 发布 `--chat-keyboard-offset` / `--chat-viewport-height` 及 `data-chat-keyboard` / `data-chat-compact`。

## Stage & Camera
- **首页活体舞台契约**：36 位基础选手组成六组阵容。日间微缩赛场用轻量玩具模型演出 24 秒循环的起跑、滑倒、反超与冲线。镜头跟随选手群，拖拽可调整视角，滚轮可缩放，交互后保留手动视角 6 秒。点击角色或解说胶囊可查看技能，键盘可逐个访问六位选手。弹窗或后台冻结表演，减动效定格在弯道。2D 纸面起跑线沿用当前阵容，也作为 WebGL 回退舞台。
- **局内 3D 镜头与手动优先**：`Board3D` + `CameraRig` 支持自动跟随当前事件，玩家手动拖动/缩放立即暂停自动运镜并提供「回到自己 / 跟随选手」复位视角；首页绝不搬入局内镜头工具条。
- **昼夜光照与 HUD 解耦**：`scene-lighting-clock.ts` 维护约 **9 分钟**本地光照周期（自动模式跨场接续，暂停/后台/断线冻结），菜单选项明确标注「自动（约9分钟）」；所有 HUD 与浮层固定使用 `--ui-surface` 与高对比语义文字，与场景明暗解耦。
- **WebGL 回退**：`SceneBoundary` 捕获 WebGL 异常或上下文丢失，给出可读回退与恢复入口，不影响继续操作。

## Elevation & Depth
- `--shadow-1`：`0 2px 8px rgba(35,73,65,.10)`，静置卡片与轻量浮动控件。
- `--shadow-2`：`0 8px 24px rgba(35,73,65,.18)`，动作坞、比赛菜单、浮层面板与通知条。
- `--shadow-3`：`0 16px 48px rgba(35,73,65,.26)`，模态弹窗。
- `--shadow-hard`：`3px 4px 0 #25464c`，纸面主按钮与选中卡片的招牌偏移硬阴影。
- 语义层级：`--z-base: 0` / `--z-sticky: 10` / `--z-dock: 20` / `--z-banner: 30` / `--z-menu: 40` / `--z-modal: 50` / `--z-toast: 60`。

## Shapes & Icons
- 圆角统一 5 档：`--radius-sm: 8px`、`--radius-md: 12px`、`--radius-lg: 14px`、`--radius-pill: 999px` 与 `50%` 圆形；禁止散落非标圆角或硬编码 `999px`。
- 线性图标采用圆头圆连接（`stroke-width: 1.7`），标准 4 档尺寸 `16 / 20 / 24 / 40px`，顶栏工具按钮纯图标显示并配完整 `aria-label` 与 `title`。

## Tokens
唯一 CSS Token 源为 `src/client/ui-theme.css`（保留顶部 `@lobby-baseline` 供 `scripts/build-lobby.mjs` 同步统一大厅兼容值，不改变大厅视觉基线）；`.impeccable/design.json` 的 `extensions.tokens` 与下表严格同步。

| Token | 值 |
|---|---|
| `--ui-font` | `-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif` |
| `--font-display` | `"ZCOOL QingKe HuangYou", var(--ui-font)` |
| `--font-print` | `Georgia, "Times New Roman", serif` |
| `--font-reading` | `"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif` |
| `--font-size-11` | `11px` |
| `--font-size-12` | `12px` |
| `--font-size-13` | `13px` |
| `--font-size-14` | `14px` |
| `--font-size-16` | `16px` |
| `--font-size-18` | `18px` |
| `--font-size-20` | `20px` |
| `--font-size-24` | `24px` |
| `--font-size-32` | `32px` |
| `--font-weight-400` | `400` |
| `--font-weight-500` | `500` |
| `--font-weight-600` | `600` |
| `--font-weight-700` | `700` |
| `--font-weight-800` | `800` |
| `--ui-text` | `#25464c` |
| `--ui-text-muted` | `#5b7268` |
| `--paper` | `#fffdf4` |
| `--brand-yellow` | `#ffda27` |
| `--brand-red` | `#f44735` |
| `--brand-blue` | `#254de4` |
| `--brand-green` | `#b5d66b` |
| `--brand-pink` | `#f6a8d0` |
| `--ui-surface` | `rgba(255,253,244,.96)` |
| `--ui-control` | `#f2f1e5` |
| `--ui-control-hover` | `#fff2bf` |
| `--ui-control-active` | `#e5edda` |
| `--ui-border` | `#c0cbb7` |
| `--ui-control-border` | `#9caf9f` |
| `--ui-accent` | `#254de4` |
| `--ui-gold` | `#b57422` |
| `--rank-gold` | `var(--ui-gold)` |
| `--rank-silver` | `#7d8a84` |
| `--rank-bronze` | `#a06a3b` |
| `--ui-focus` | `#254de4` |
| `--radius-sm` | `8px` |
| `--radius-md` | `12px` |
| `--radius-lg` | `14px` |
| `--radius-pill` | `999px` |
| `--ui-space` | `4px` |
| `--shadow-1` | `0 2px 8px rgba(35,73,65,.10)` |
| `--shadow-2` | `0 8px 24px rgba(35,73,65,.18)` |
| `--shadow-3` | `0 16px 48px rgba(35,73,65,.26)` |
| `--shadow-hard` | `3px 4px 0 #25464c` |
| `--z-base` | `0` |
| `--z-sticky` | `10` |
| `--z-dock` | `20` |
| `--z-banner` | `30` |
| `--z-menu` | `40` |
| `--z-modal` | `50` |
| `--z-toast` | `60` |
| `--duration-1` | `120ms` |
| `--duration-2` | `180ms` |
| `--duration-3` | `240ms` |
| `--ui-touch-size` | `44px` |

减弱动态覆盖：`@media (prefers-reduced-motion: reduce)` 内的 `:root` 与 `html[data-motion="reduce"]` 将 `--duration-1` / `--duration-2` / `--duration-3` 置为 `0ms`。

## Components & Craft
- **「一起玩」左上归航芯片（`.lobby-return-chip`）**：全站唯一返回大厅入口，固定左上 `44×44px`，内含 `←` 图标与右上四格倾斜微徽记（hover/focus 清晰浮现）。在房内点击弹确认窗，确认后仅安全暂离导航，**绝不发送 `leave` 或清除本地恢复凭据**。
- **实体牌券感「房间码芯片」（`.room-code-chip`）**：候场与沉浸比赛顶栏共享，暖黄票根底色配内缩虚线与 16px 复制图标，`aria-label="复制房间码"`；点击复制公开码并弹 Toast `已复制房间码`，失败平滑降级为三关闭手动复制窗。
- **独立弹窗与无障碍**：基于原生 `<dialog>` + `showModal()`、`closedby="any"`（含 pointer 坐标兜底兼容 Safari）与 `overscroll-behavior: contain`；支持点遮罩、`×`、`Esc` 三关闭、焦点锁与自动回焦；常规交互热区 ≥ `44×44px`，全局 `:focus-visible` 统一 `3px solid var(--ui-focus)`、`outline-offset: 3px`。

## In-Game Feedback
- **双频道通知队列（`NoticeQueue`）**：
  - **频道 A（系统 Toast，`--z-toast: 60`）**：展示复制房间码/邀请链接、改名成功等系统即时反馈，按文本去重、FIFO 顺播，不被公开事件覆盖。
  - **频道 B（局内公开事件/技能播报，`--z-banner: 30`）**：按服务端事件 ID 去重（断线重连不重播历史）、合并积压时展示最新事件与「另 N 条记录 ›」，单条显示「记录 ›」，点击打开事件记录。模态弹窗、后台、普通骰、决斗骰、技能揭示与 `RaceMoment` 演出期间隐藏播报并冻结倒计时，结束后续播。
- **「轮到你了」统一多模态信号（`turn-cue.ts`）**：轮到本人掷骰或决策时，为南侧 `.floating-roll` / `.race-choice-dock` 标记 `data-your-turn="true"`，触发 1 次高对比度边框呼吸脉冲（减动效态改为静态高亮框）并播放 1 声按回合键去重的轻脆提示音（受静音开关控制，首帧/重连不误响）。
- **操作防误触与暂收**：掷骰单步提交并锁定防双击；`ChoiceDock` 支持随时折叠暂收查看盘面与展开恢复，选项详情可 `Esc` 返回选项列表。

## Do's and Don'ts
- 保留暖纸 `#fffdf4`、品牌五色、硬阴影 `3px 4px 0 #25464c` 与起跑线角色群像的纸面嘉年华气质。
- 严格遵守家族词表（`玩法规则`、`创建房间`、`加入房间`、`单人练习`、`暂无公开房间`、`复制房间码`、`邀请朋友`、`退出房间`、`解散房间`、`开始游戏`、`再来一局`、`前往下一场`）。
- 绝不在首页平铺长表单、四格按钮或线路选择大横框；绝不在返回大厅路径调用退房协议。
- 修改 `src/client/ui-theme.css` 后必须保持 `@lobby-baseline` 完整并校验统一大厅构建产物无破坏。
