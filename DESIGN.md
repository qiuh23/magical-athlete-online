---
name: 胡闹运动会 · 纸面嘉年华
description: 以角色和赛道为主体，用暖纸面、鲜明品牌色、自托管圆润海报字体和偏移硬阴影组织比赛信息。
colors:
  primary: '#d13425'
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
角色与赛道是比赛画面的主体。界面确立唯一美术人格 **「实体微缩桌游嘉年华（Tactile Tabletop Carnival）」**：以暖纸面 `#fffdf4`、深青墨线 `#25464c`、鲜明原色角色（搭配低饱和粉彩纸面卡底）、自托管圆润海报字体和三层实体器物材质（零重度毛玻璃）组织比赛信息，同时承接「一起玩」家族的四层一屏首页、全局唯一左上归航芯片、实体牌券感房间码芯片、统一「轮到你了」信号与三频道反馈。

## Colors
UI 语义色、卡面粉彩底色与场景美术装饰色严格分层：
- **正文与表面**：正文与主轮廓使用 `--ui-text`（`#25464c`），次级说明使用 `--ui-text-muted`（`#5b7268`），操作层暖纸面使用 `--paper`（`#fffdf4`），信息层高不透明纸面使用 `--ui-surface`（`rgba(255, 253, 244, 0.96)`）。
- **控件态与边框**：控件默认/悬停/激活分别为 `--ui-control`、`--ui-control-hover`、`--ui-control-active`；细分隔线 `--ui-border`（`#c0cbb7`），信息层边框 `--ui-control-border`（`#9caf9f`），操作层墨线轮廓 `2px solid var(--ui-text)`。
- **品牌色与对比度红线**：品牌黄/红/蓝/绿/粉对应 `--brand-yellow`、`--brand-red`、`--brand-blue`、`--brand-green`、`--brand-pink`。主操作和危险操作的实心按钮使用发令红 `--ui-primary`（`#d13425`）配 `--paper` 文字，对比度为 4.87∶1，达到 WCAG AA。`--brand-red`（`#f44735`）用于彩旗、提示点与装饰边框；选中与焦点统一使用跑道蓝 `--ui-accent` / `--ui-focus`（`#254de4`）；轮到你高亮使用赛场黄 `--brand-yellow`（`#ffda27`）。小号/正文警告与报错使用 WCAG AA 增强色 `--ui-gold-text`（`#8f5610`）与 `--ui-danger-text`（`#c22e22`）；大号排名奖牌使用 `--rank-gold`（`var(--ui-gold)`）、`--rank-silver`、`--rank-bronze`。
- **角色立绘反转图底饱和度**：`PortraitScene` 卡面背景使用 5 档低饱和暖纸粉彩（`meadow: #e2f0e4`、`dusk: #ece6f6`、`tide: #e1ecfa`、`rose: #fae6ef`、`honey: #faf1d4`）配极轻 6% 纸面网点；`PortraitFinish` 提亮 21 组角色主色中调与亮部饱和度，统一扎实墨线 `#25464c`，让 151 位角色在浅纸底上成为唯一视觉主角。
- **装饰色隔离**：3D 赛场材质、角色插画、灯光与粒子独立管理，严禁紫蓝渐变、赛博霓虹或 emoji 图标。

## Typography
- **严格收拢 ≤2 套核心字体**：
  - `--font-display`（`"ZCOOL QingKe HuangYou", var(--ui-font)`，本地自托管 SIL OFL 1.1 子集，`font-display: swap`）：用于首页主标题、阶段与弹窗大标题、**角色卡中文名**、排名奖牌、大号骰面与倒计时。
  - `--ui-font`（系统无衬线 + `tabular-nums`）：用于按钮、技能正文、状态栏、表单与说明。
- **淘汰旧装饰字体**：移除 `--font-print` 及角色卡复古斜体眉标（改为简洁编号徽章 `#xxx` 与触发时机色标）；`--font-reading`（阅读衬线）仅在《玩法规则》长文弹窗内保留。
- **5 档核心字阶与字重**：淘汰 `11px` 极小正文，收拢为 `--font-size-12`（`12px`，角标/辅助底线）、`--font-size-14`（`14px`，正文/技能/按钮）、`--font-size-16`（`16px`，卡片/面板标题）、`--font-size-22`（`22px`，阶段/角色名/弹窗标题）、`--font-size-32`（`32px`，海报/大号数字；桌面首页主标题支持 `clamp(32px, 5.2vw, 96px)`）与 5 档字重 `--font-weight-400` 至 `--font-weight-800`。

## Layout
- **四层一屏首页（零滚动直达）**：
  1. **常驻极简顶栏**：左侧 `[←]` 归航芯片置品牌前 + `胡闹运动会` + `国内站`/`海外站` 小字与连接状态点；右侧仅纯图标按钮（`玩法规则`、提示音、`设置`，线路检测与偏好收进设置弹窗）。
  2. **满屏微缩赛场**铺满顶栏下方。海报标题下的实时解说胶囊可打开焦点选手技能，舞台边缘提供换阵容与 2D / 3D 切换。
  3. **暖纸浮岛动作坞**在底部居中，最大宽度 440px，短横屏移至右侧。顶部一行紧凑昵称区（国内站固定词库 + 骰子图标换名；海外站可编辑输入），下方严格并排三格：`创建房间`（唯一主操作红底硬阴影）、`加入房间`、`单人练习`（弹窗内切换纯单人练习 / 人机对战 1–7 电脑）。
  4. **降级信息条**以单行暖纸胶囊停靠在动作坞下方，收容可恢复房间小字链接与默认收起的公开房间目录入口（展开后空态严格为 `暂无公开房间`）。
- **全流程外壳**。界面由 `projectUiViewModel` 投影当前舞台、可见赛况与操作权限。`RoomShell` 组合首页和候场顶栏、选人阶段栏与沉浸赛场。选人、比赛和结算共用 `RoomMenuDrawer`，菜单内容独立滚动。
- **结算操作**。单场和最终成绩保留赛场，`ResultsChromeBar` 左侧返回大厅，中间显示连接、暂停或续赛投票，右侧提供房间码与比赛菜单。房主可以直接继续对局。积分明细与设置在面板内部滚动，底部操作始终可达。保存设置后若重开失败，只重试重新开局。
- **统一断点与视口阈值**：
  - 宽度 3 档：手机竖屏 `≤640px`、平板/窄桌面 `641–1024px`、宽桌面 `>1024px`。
  - 短横屏：`(orientation: landscape) and (max-height: 600px)`（首页转为左右双列一屏零滚动，比赛页压缩高度保证操作坞可达）。
  - JS 视口测量：`useRaceHudGeometry` 动态发布 `--race-tl-width`、`--race-tr-width`、`--race-br-width`、`--race-status-width`、`--race-status-bottom` 与 `--race-chat-height`；`RoomChat` 通过 `visualViewport` 发布 `--chat-keyboard-offset` / `--chat-viewport-height` 及 `data-chat-keyboard` / `data-chat-compact`。

## Stage & Camera
- **首页活体舞台契约**：36 位基础选手组成六组阵容。日间微缩赛场用轻量玩具模型演出 24 秒循环的起跑、滑倒、反超与冲线。镜头跟随选手群，拖拽可调整视角，滚轮可缩放，交互后保留手动视角 6 秒。点击角色或解说胶囊可查看技能，键盘可逐个访问六位选手。弹窗或后台冻结表演，减动效定格在弯道。2D 纸面起跑线沿用当前阵容，也作为 WebGL 回退舞台。
- **局内 3D 镜头与手动优先**：`Board3D` + `CameraRig` 支持自动跟随当前事件，玩家手动拖动/缩放立即暂停自动运镜并提供「回到自己 / 跟随选手」复位视角；首页绝不搬入局内镜头工具条。
- **昼夜光照与 HUD 解耦**：`scene-lighting-clock.ts` 维护约 **9 分钟**本地光照周期（自动模式跨场接续，暂停/后台/断线冻结），菜单选项明确标注「自动（约9分钟）」；所有 HUD 与浮层固定使用 `--ui-surface` 与高对比语义文字，与场景明暗解耦。
- **WebGL 回退**：`SceneBoundary` 捕获 WebGL 异常或上下文丢失，给出可读回退与恢复入口，不影响继续操作。

## Elevation & Depth
三层实体器物材质通过轮廓和阴影分级，背景保持清晰。
- **信息层（`--shadow-1`）**：`0 4px 12px rgba(37, 70, 76, 0.14)`，搭配高不透明暖纸面 `--ui-surface` 与 `1.5px solid var(--ui-control-border)`，用于小地图、行动顺序条、状态胶囊。
- **操作层（`--shadow-tactile` / `--shadow-hard`）**：实心暖纸面 `--paper` + `2px solid #25464c` 轮廓；常规实体控件、角色卡、房间码牌券与 ChoiceDock 使用 `--shadow-tactile`（`2px 3px 0 #25464c`），主操作按钮与选中态使用 `--shadow-hard`（`3px 4px 0 #25464c`），`:active` 物理下沉 `translate(2px, 2px)` 并收敛阴影。
- **浮层与弹窗（`--shadow-2` / `--shadow-3`）**：`0 8px 24px rgba(37, 70, 76, 0.18)` 用于动作坞、侧滑菜单、结算面板；`0 16px 48px rgba(37, 70, 76, 0.26)` 用于模态弹窗。
- **CSS `@layer` 分层架构**：全部样式按 `@layer tokens, base, components, views, responsive;` 声明确定性层叠次序，禁止跨文件重复覆写同一选择器。
- **语义层级**：`--z-base: 0` / `--z-sticky: 10` / `--z-dock: 20` / `--z-banner: 30` / `--z-menu: 40` / `--z-modal: 50` / `--z-toast: 60`。

## Shapes & Icons
- 圆角统一使用 `--radius-sm: 8px`、`--radius-md: 12px`、`--radius-lg: 14px`、`--radius-pill: 999px` 与 `--radius-circle`（`50%`）圆形；禁止散落非标圆角或硬编码 `999px`。
- 线性图标采用圆头圆连接（`stroke-width: 1.7`），标准 4 档尺寸 `16 / 20 / 24 / 40px`，顶栏工具按钮纯图标显示并配完整 `aria-label` 与 `title`。

## Tokens
游戏的 CSS Token 以 `src/client/ui-theme.css` 为准，`.impeccable/design.json` 的 `extensions.tokens` 与下表保持同步。统一大厅在 `qiuh23/game-lobby` 独立维护样式。

| Token | 值 |
|---|---|
| `--ui-font` | `-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif` |
| `--font-display` | `"ZCOOL QingKe HuangYou", var(--ui-font)` |
| `--font-reading` | `"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif` |
| `--font-size-12` | `12px` |
| `--font-size-14` | `14px` |
| `--font-size-16` | `16px` |
| `--font-size-22` | `22px` |
| `--font-size-32` | `32px` |
| `--font-weight-400` | `400` |
| `--font-weight-500` | `500` |
| `--font-weight-600` | `600` |
| `--font-weight-700` | `700` |
| `--font-weight-800` | `800` |
| `--ui-text` | `#25464c` |
| `--ui-text-muted` | `#5b7268` |
| `--paper` | `#fffdf4` |
| `--ui-primary` | `#d13425` |
| `--brand-yellow` | `#ffda27` |
| `--brand-red` | `#f44735` |
| `--brand-blue` | `#254de4` |
| `--brand-green` | `#b5d66b` |
| `--brand-pink` | `#f6a8d0` |
| `--ui-surface` | `rgba(255, 253, 244, 0.96)` |
| `--ui-control` | `#f2f1e5` |
| `--ui-control-hover` | `#fff2bf` |
| `--ui-control-active` | `#e5edda` |
| `--ui-border` | `#c0cbb7` |
| `--ui-control-border` | `#9caf9f` |
| `--ui-accent` | `#254de4` |
| `--ui-gold` | `#b57422` |
| `--ui-gold-text` | `#8f5610` |
| `--ui-danger-text` | `#c22e22` |
| `--rank-gold` | `var(--ui-gold)` |
| `--rank-silver` | `#7d8a84` |
| `--rank-bronze` | `#a06a3b` |
| `--ui-focus` | `#254de4` |
| `--radius-sm` | `8px` |
| `--radius-md` | `12px` |
| `--radius-lg` | `14px` |
| `--radius-pill` | `999px` |
| `--radius-circle` | `50%` |
| `--ui-space` | `4px` |
| `--shadow-1` | `0 4px 12px rgba(37, 70, 76, 0.14)` |
| `--shadow-2` | `0 8px 24px rgba(37, 70, 76, 0.18)` |
| `--shadow-3` | `0 16px 48px rgba(37, 70, 76, 0.26)` |
| `--shadow-tactile` | `2px 3px 0 #25464c` |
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
| `--family-chrome-top` | `max(8px, env(safe-area-inset-top))` |
| `--family-chrome-left` | `max(16px, env(safe-area-inset-left))` |

减弱动态覆盖：`@media (prefers-reduced-motion: reduce)` 内的 `:root` 与 `html[data-motion="reduce"]` 将 `--duration-1` / `--duration-2` / `--duration-3` 置为 `0ms`。

## Components & Craft
- **「一起玩」左上归航芯片（`.lobby-return-chip`）**：全站唯一返回大厅入口，固定左上 `44×44px`，内含 `←` 图标与右上四格倾斜微徽记（hover/focus 清晰浮现）。在房内点击弹确认窗，确认后仅安全暂离导航，**绝不发送 `leave` 或清除本地恢复凭据**。
- **实体牌券感「房间码芯片」（`.room-code-chip`）**：候场与沉浸比赛顶栏共享，暖黄票根底色配内缩虚线与 16px 复制图标，`aria-label="复制房间码"`；点击复制公开码并弹 Toast `已复制房间码`，失败平滑降级为三关闭手动复制窗。
- **独立弹窗与无障碍**：基于原生 `<dialog>` + `showModal()`、`closedby="any"`（含 pointer 坐标兜底兼容 Safari）与 `overscroll-behavior: contain`；支持点遮罩、`×`、`Esc` 三关闭、焦点锁与自动回焦；常规交互热区 ≥ `44×44px`，全局 `:focus-visible` 统一 `3px solid var(--ui-focus)`、`outline-offset: 3px`。

## In-Game Feedback
- **频道 A · 操作反馈**。`ToastHost` 依次显示复制房间码、邀请链接和昵称更新等短提示。沉浸界面的操作错误可单独关闭，`RaceStatusSlot` 继续显示当前选手和具体动作，素材或画质提示排在下方。
- **频道 B · 赛场演出**。`RaceMoment` 与 `AbilityReveal` 按回放进度呈现关键事件与技能。播放时只显示当前演出与赛场快照，追上实时进度后再显示等待哪位选手执行什么动作。
- **频道 C · 事件记录**。`EventLog` 保留可回看的公开记录，菜单提示未读数，结算积分明细可定位到对应场次、玩家与计分类别。
- **五层浮层协调**。`OverlayManager` 协调续赛投票等强制提示、可堆叠的原生弹窗、非模态决策坞、互斥的房间菜单与盘面浮窗、聊天预览。菜单打开时收到本人决策，黄色提示条显示「轮到你了」和「切回选择」。提交中禁止关闭，有未保存修改时先确认放弃，保留继续编辑的选择。
- **海外站聊天**。`RoomChat` 的按钮在展开和收起时保持同一位置。仅最新一条实时消息在按钮旁预览约 8 秒，悬停、聚焦或页面隐藏时暂停计时。弹窗与入场、骰子和技能演出期间静默，未读数保留，普通选项不会抑制预览。拖动赛场时收起的聊天区域透明度降至 `0.12` 并停止接收指针。聊天窗口依据 `visualViewport` 避让软键盘，给决策坞和结算操作留出空间。
- **「轮到你了」统一多模态信号（`turn-cue.ts`）**：轮到本人掷骰或决策时，为南侧 `.floating-roll` / `.race-choice-dock` 标记 `data-your-turn="true"`，触发 1 次高对比度边框呼吸脉冲（减动效态改为静态高亮框）并播放 1 声按回合键去重的轻脆提示音（受静音开关控制，首帧/重连不误响）。
- **操作防误触与暂收**：掷骰单步提交并锁定防双击。路线箭头标注「即点即走」，涉及目标、代价或换位的选择标注「预选后确认」。`ChoiceDock` 支持随时折叠暂收查看盘面与展开恢复，选项详情可 `Esc` 返回选项列表。

## Do's and Don'ts
- 保留暖纸 `#fffdf4`、品牌五色、硬阴影 `3px 4px 0 #25464c` 与起跑线角色群像的纸面嘉年华气质。
- 严格遵守家族词表（`玩法规则`、`创建房间`、`加入房间`、`单人练习`、`暂无公开房间`、`复制房间码`、`邀请朋友`、`退出房间`、`解散房间`、`开始游戏`、`再来一局`、`前往下一场`）。
- 绝不在首页平铺长表单、四格按钮或线路选择大横框；绝不在返回大厅路径调用退房协议。
- 保留 `src/client/ui-theme.css` 首行对游戏与统一大厅样式归属的说明。
