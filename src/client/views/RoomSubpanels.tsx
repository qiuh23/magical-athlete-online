import { useEffect, useState, type CSSProperties } from 'react';
import type { Racer, RoomView } from '../../shared/types.js';
import { STATIONMASTER_CONTACT } from '../../shared/security.js';
import { CHARACTERS } from '../../shared/characters.js';
import { COPY_ABILITY_PROJECT_NOTES } from '../../shared/character-info.js';
import { racersPerPlayer } from '../../shared/room-config.js';
import { MAPS_RULES_VERSION, SCHEDULE_RULES_VERSION, FAN_V3_RULES_VERSION } from '../../shared/rules-versions.js';
import { SECOND_WIND_PROJECT_NOTES } from '../../shared/second-wind.js';
import { FAN_CHARACTERS } from '../../shared/fan-expansions.js';
import { IS_CN_SITE } from '../site-edition.js';
import { EditionBadge } from '../CharacterFilters.js';
import { Avatar } from '../avatars.js';
import { Icon } from '../Icons.js';
import { Modal } from '../Modal.js';
import { PortraitScene } from '../PortraitScene.js';
import { CharacterOwnership, StepdadTarget, characterContext, currentController } from '../character-context.js';
import { EggAbility, EffectiveAbilities } from '../CharacterAbilities.js';
import { rankPlayersByScore } from '../standings.js';

export const characters = CHARACTERS;
export const findCharacter = (id: string) => characters.find((character) => character.id === id);
export const characterName = (id: string) => findCharacter(id)?.nameZh ?? id;
export const multiplayerModeLabel = (room:RoomView) => room.players.length >= 7 ? '7～8 人扩展规则' : room.players.length === 2 ? '两人双角色模式' : room.players.length === 3 ? racersPerPlayer(3,room.config) === 2 ? '三人双角色模式' : '三人单角色模式' : '标准模式';
export const timingLabels: Record<string,string> = {
  'main-roll-final':'主移动骰最终确定后', 'main-roll':'掷主移动骰时', 'other-main-roll':'其他选手掷主移动骰时',
  'main-move':'主移动时', 'main-modifier':'计算主移动距离时', 'main-replacement':'代替正常主移动',
  'main-allocation':'分配主移动距离时', 'main-stop':'主移动结束并停下时', 'next-main':'下一次主移动时',
  'before-main':'主移动前', 'before-main-roll':'掷主移动骰前', 'before-move':'开始移动前',
  'after-main-move':'主移动完成后', 'movement-step':'移动途中逐格处理', move:'移动时', warp:'传送时',
  passed:'发生越过时', pass:'越过其他选手时', stop:'停在格子上', 'before-stop':'即将停在格子上时',
  'shared-space':'与其他选手同格时', 'leader-change':'领跑选手变化时', continuous:'持续生效',
  'turn-start':'回合开始', 'first-turn-start':'自己的首次回合开始', 'turn-end':'回合结束',
  'before-race':'赛前', 'race-end':'比赛结束', draft:'选秀时',
  'before-first-finish':'首名选手冲线结算前', 'first-finish':'首名选手冲线时',
  'action-complete':'一个动作及其效果完成后', 'power-complete':'能力结算完成后',
  'power-done':'能力结算完成后', 'ability-complete':'能力结算完成后', reaction:'其他能力生效前',
  'reroll-window':'可以决定是否重掷时', 'any-roll':'任意掷骰时', 'raw-die':'骰子最初点数出现时',
  'contest-roll':'掷对抗骰时', 'ability-roll':'掷技能骰时', 'recovery-roll':'掷恢复骰时',
  'push-your-luck':'追加掷骰时', 'choose-die':'选择骰子时', 'adjust-die':'调整骰子点数时',
  'secret-guess':'猜测秘密点数时', 'secret-choice':'秘密选择时', 'choose-target':'选择目标时',
  trip:'绊倒时', 'trip-immunity':'受到绊倒效果时', recovery:'起身阶段', recover:'从绊倒起身时',
  score:'获得积分时', copy:'复制能力时', discard:'弃牌时',
};
export type ShowCharacter = (id: string, racerId?: string) => void;
export interface CharacterDetail { id: string; racerId?: string; roomCode?: string; round?: number; }
export const phaseLabels = { lobby: '赛前集合', draft: '组建你的队伍', selection: '秘密选择运动员', race: '比赛进行中', results: '单场成绩', finished: '总成绩', paused: '比赛已暂停' };
export const setting = (key: string, fallback: boolean) => { try { const value = localStorage.getItem(`magical-athlete:${key}`); return value === null ? fallback : value === 'true'; } catch { return fallback; } };
export function Button({ children, secondary = false, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { secondary?: boolean }) {
  return <button className={`button ${secondary ? 'button-secondary' : ''} ${className}`} {...props}>{children}</button>;
}
export function LandscapeControl({ className }: { className: string }) {
  return <span className="landscape-control" data-landscape-control><button type="button" className={className} data-screen-direction aria-pressed="false">横屏</button><small className="landscape-help" data-landscape-help role="status" aria-live="polite" hidden /></span>;
}
export function ProjectLinks({ settings = false }: { settings?: boolean }) {
  return <><span>非官方同好项目</span><a href="https://www.cmyk.games/products/magical-athlete" target="_blank" rel="noreferrer">认识 CMYK 原作 ↗</a>{IS_CN_SITE ? settings && <details><summary>隐私说明</summary><p>本站仅使用固定随机昵称。原浏览器保存房间身份，清除站点数据后可能无法恢复座位。请勿分享重连凭据。</p></details> : <details><summary>隐私与举报</summary><p>昵称和最近100条聊天用于房间互动，随房间业务存档清理；不为六个月网络日志保存全部聊天。网络连接来源、时间、房间/成员编号和安全操作记录用于运行安全，保留至少六个日历月；站长处置及指定证据默认90天，依法保全可延长。站长可隐藏消息、处理昵称、限制聊天改名或关闭房间。请勿发布违法信息或他人个人资料。</p><p>举报请发送服务器、房间码、消息编号、时间和原因至 <a href={`mailto:${STATIONMASTER_CONTACT}`}>{STATIONMASTER_CONTACT}</a>。不要提供密码、令牌或证件。身份核验等适用要求仍待属地确认，当前浏览器重连凭据并非实名核验。</p></details>}</>;
}

export type EntryConnection = 'checking' | 'ready' | 'error';
export function RoomLifetime({ expiresAt }: { expiresAt?: number; mode?: RoomView['mode'] }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  if (!expiresAt || expiresAt === Number.MAX_SAFE_INTEGER) return <>房主在线时无固定到期时间</>;
  const minutes = Math.max(0, Math.ceil((expiresAt - now) / 60_000));
  return <span title={`到期时间：${new Date(expiresAt).toLocaleString('zh-CN')}`}>{minutes ? `剩余 ${minutes >= 60 ? `${Math.floor(minutes / 60)} 小时 ` : ''}${minutes % 60} 分钟` : '即将到期'} · 截止 {new Date(expiresAt).toLocaleString('zh-CN')}</span>;
}

export function RacerSummary({ racer, room, onDetail }: { racer: Racer; room: RoomView; onDetail: ShowCharacter }) {
  const player = currentController(room,racer);
  return <button className={`racer-summary ${racer.id === room.currentRacerId ? 'active' : ''} ${racer.eliminated ? 'eliminated' : ''}`} onClick={() => onDetail(racer.characterId, racer.id)} style={{ '--player-color': player?.color } as CSSProperties}><Avatar id={racer.characterId} /><span><strong>{characterName(racer.characterId)}</strong><small>{player?.seat !== undefined ? player.seat + 1 : ''} · {player?.name}</small></span><b>{racer.eliminated ? '出局' : racer.finished ? `第${racer.rank ?? '—'}名` : `${racer.position}格`}{racer.tripped && <small>绊倒</small>}</b></button>;
}

export function Scoreboard({ room }: { room: RoomView }) { return <section className="scoreboard"><h2>积分榜 <Icon kind="trophy" size={21} /></h2><div>{rankPlayersByScore(room.players).map(({ player, rank }) => <div className={player.id === room.selfId ? 'score-self' : ''} key={player.id} data-rank={rank}><span className="score-rank">{rank}</span><i style={{ background: player.color }} /><strong>{player.name}{player.id === room.selfId && <small>你</small>}{player.isAI && <small>电脑</small>}{!!player.nicknameBadge && <small>#{player.nicknameBadge}</small>}</strong>{!player.connected && <span className="offline-note">离线</span>}<b>{player.score}<small>分</small></b></div>)}</div></section>; }

export function MyTeam({ room, onDetail }: { room: RoomView; onDetail: ShowCharacter }) {
  const self = room.players.find(p => p.id === room.selfId);
  if (room.role === 'spectator' || !self) return null;
  const cards = [...new Set([...(self.hand ?? []), ...self.used])];
  if (!cards.length) return null;
  return <section className="my-team"><h2>我的队伍 <small>仅你可见</small></h2><div>{cards.map(id => <button className={self.used.includes(id) ? 'used' : ''} key={id} onClick={() => onDetail(id, ['race', 'results', 'finished'].includes(room.phase) ? room.racers.find(racer => racer.playerId === room.selfId && racer.characterId === id)?.id : undefined)}><Avatar id={id} /><span><strong>{characterName(id)}</strong><small>{self.used.includes(id) ? '已上场' : '待上场'}</small></span></button>)}</div></section>;
}
export function CharacterModal({ id, racerId, room, onDetail, onClose }: { id: string; racerId?: string; room?: RoomView; onDetail: ShowCharacter; onClose: () => void }) {
  const character = findCharacter(id);
  const [selectedId, setSelectedId] = useState(racerId);
  useEffect(() => setSelectedId(racerId), [id, racerId]);
  const context = characterContext(room, id);
  const racer = context.racers.find(current => current.id === selectedId) ?? context.racers[0];
  const requestedInstanceId = selectedId ?? racerId;
  const adaptation = FAN_CHARACTERS.find(card => card.id === id)?.adaptation;
  const copyNote = !room || [MAPS_RULES_VERSION,SCHEDULE_RULES_VERSION,FAN_V3_RULES_VERSION].includes(room.rulesVersion??'') ? COPY_ABILITY_PROJECT_NOTES[id] : undefined;
  const printedAbility = <><p className="full-ability">{character?.ability ?? '角色资料正在载入。'}</p>{character?.example && <p className="ability-example"><strong>例子：</strong>{character.example}</p>}{adaptation && <p className="character-project-note">数字化适配与项目裁定：{adaptation}</p>}{SECOND_WIND_PROJECT_NOTES[id] && <p className="character-project-note">{SECOND_WIND_PROJECT_NOTES[id]}</p>}{copyNote && <p className="character-project-note"><strong>复制交互的项目裁定：</strong>{copyNote}</p>}</>;
  return <Modal title={characterName(id)} onClose={onClose}>
    <div className="character-modal character-detail">
      <header className="character-identity"><div className="modal-avatar"><PortraitScene id={id} /></div><div><p className="identity-kicker">角色身份</p><p className="identity-name">{characterName(id)}</p><p className="english-name">{character?.nameEn ?? id}</p><EditionBadge character={character} /></div></header>
      {racer && <CharacterOwnership room={room} characterId={id} selectedId={racer.id} onSelect={setSelectedId} />}
      {requestedInstanceId && !context.racers.some(current => current.id === requestedInstanceId) && <p className="stale-instance-note">原先查看的选手已不在本场；以下显示当前可见信息。</p>}
      {racer ? <>
        <EffectiveAbilities racer={racer} room={room} onDetail={onDetail} />
        <StepdadTarget room={room} racer={racer} />
        {racer.characterId === 'egg' && <EggAbility racer={racer} onDetail={onDetail} />}
        <details className="printed-ability"><summary>角色基础能力 <small>查看完整说明与补充裁定</small></summary>{printedAbility}</details>
      </> : <section className="catalog-ability" aria-label="角色能力"><h3>角色能力</h3>{printedAbility}</section>}
      {!racer && <CharacterOwnership room={room} characterId={id} onSelect={setSelectedId} />}
      {character && <details className="character-sources"><summary>详细规则与来源</summary><dl className="character-rule-metadata"><dt>发动时点</dt><dd>{character.timing.map(timing => timingLabels[timing] ?? '按能力说明触发').join(' / ') || '无特殊能力'}</dd><dt>发动方式</dt><dd>{character.optional ? '包含可选效果：按能力说明选择是否使用，其余效果自动生效' : '满足条件时自动生效；需要选择目标或结果时，由操控该选手的玩家决定'}</dd><dt>作用对象</dt><dd>{character.targets}</dd><dt>次数限制</dt><dd>{character.limit ?? '每次满足能力说明中的条件时触发'}</dd><dt>持续时间</dt><dd>{character.duration}</dd><dt>规则参考</dt><dd>{character.verification ?? (character.verified ? '基础盒与发行商 FAQ' : '尚未与官方逐卡核对')}</dd></dl>{character.sources.map((source, index) => <p key={`${source.url}-${index}`}><a href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a><br />{source.locator} · {source.version}</p>)}{character.imageUrl && <p><a href={character.imageUrl} target="_blank" rel="noreferrer">外形参考图片 ↗</a></p>}</details>}

    </div>
  </Modal>;
}
