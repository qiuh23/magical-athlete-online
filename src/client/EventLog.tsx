import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { validatePublicEventBatch } from '../shared/public-events.js';
import type { GameEvent, RoomView } from '../shared/types.js';
import type { RoomConnection } from './network.js';
import { CHARACTERS } from '../shared/characters.js';
import { TWIST_CARDS } from '../shared/twists.js';
import { Icon, type IconKind } from './Icons.js';
import { EventArt, eventVisual } from './EventArt.js';

export type ScoreCategory = 'placement' | 'map' | 'skill' | 'event';
export interface EventLogFocusFilter {
  round: number;
  playerId: string;
  playerName: string;
  category: ScoreCategory;
  label: string;
}

export function classifyScoreEvent(event: GameEvent): ScoreCategory | undefined {
  if (event.type === 'finish') return 'placement';
  if (event.type !== 'score') return undefined;
  if (event.cause === 'track-star' || /[（(]赛道星格[）)]/.test(event.text)) return 'map';
  if (event.cause?.startsWith('thirds-') || event.cause?.startsWith('twist-') || /[（(](?:特殊赛事|变化卡)/.test(event.text)) return 'event';
  return 'skill';
}

/** Extract events belonging to a specific round and score category for a player.
 * Replays chronological ownership changes forward so multi-hop transfers credit the
 * exact beneficiary at event time, and never leaks another round's events. */
export function filterRoundCategoryEvents(
  events: readonly GameEvent[],
  room: Pick<RoomView, 'round' | 'players' | 'racers' | 'results'>,
  filter: EventLogFocusFilter,
): { roundEvents: GameEvent[]; matched: GameEvent[]; boundaryComplete: boolean } {
  const revealIndices: number[] = [];
  for (let i = 0; i < events.length; i++) {
    if (events[i]!.type === 'reveal') revealIndices.push(i);
  }
  let roundEvents: GameEvent[] = [];
  let boundaryComplete = false;
  if (room.round >= 1) {
    const offsetFromLatest = room.round - filter.round;
    const revealSlot = revealIndices.length - 1 - offsetFromLatest;
    if (revealIndices.length > 0 && revealSlot >= 0 && revealSlot < revealIndices.length) {
      const start = revealIndices[revealSlot]!;
      const end = revealSlot + 1 < revealIndices.length ? revealIndices[revealSlot + 1]! : events.length;
      roundEvents = events.slice(start, end);
      boundaryComplete = true;
    } else if (offsetFromLatest === 0 && revealIndices.length === 0) {
      // Current round whose reveal scrolled out of the recent log window.
      roundEvents = [...events];
      boundaryComplete = (events[0]?.id ?? 1) <= 1;
    } else {
      // Target earlier round is outside the current window; require archive fetch.
      return { roundEvents: [], matched: [], boundaryComplete: false };
    }
  } else {
    roundEvents = [...events];
    boundaryComplete = true;
  }

  const roundResult = room.results.find(item => item.round === filter.round);
  const racerOwner = new Map<string, string>();
  const initialOwnerFromSource = (source: string | undefined): string | undefined => {
    if (!source) return undefined;
    // Engine racer IDs are `${playerId}:${round}:${index}`, surviving player renames across rounds.
    const byPrefix = room.players.find(player => source.startsWith(`${player.id}:`));
    return byPrefix?.id;
  };
  if (filter.round === room.round) {
    for (const racer of room.racers) racerOwner.set(racer.id, racer.identityPlayerId ?? racer.playerId);
  } else {
    for (const place of roundResult?.placements ?? []) racerOwner.set(place.racerId, place.playerId);
    for (const event of roundEvents) {
      for (const id of [event.source, ...(event.targets ?? [])]) {
        if (!id || racerOwner.has(id)) continue;
        const ownerId = initialOwnerFromSource(id);
        if (ownerId) racerOwner.set(id, ownerId);
      }
    }
  }
  const transferSeen = new Set<string>();
  const playerByNamePrefix = (text: string): string | undefined => {
    // Longest player name first to avoid prefix collisions.
    const sorted = [...room.players].sort((a, b) => b.name.length - a.name.length);
    return sorted.find(player => text.startsWith(`${player.name} `) || text.startsWith(`${player.name}的`))?.id;
  };

  const matched: GameEvent[] = [];
  for (const event of roundEvents) {
    for (const change of event.changes ?? []) {
      if (change.playerId !== undefined) {
        racerOwner.set(change.racerId, change.playerId);
        transferSeen.add(change.racerId);
      }
    }
    if (classifyScoreEvent(event) !== filter.category) continue;
    let beneficiaryId: string | undefined;
    if (filter.round === room.round || (event.source && (transferSeen.has(event.source) || !!initialOwnerFromSource(event.source)))) {
      beneficiaryId = event.source ? racerOwner.get(event.source) : undefined;
    }
    if (!beneficiaryId) beneficiaryId = playerByNamePrefix(event.text);
    if (!beneficiaryId && event.source) beneficiaryId = racerOwner.get(event.source);
    if (beneficiaryId === filter.playerId) matched.push(event);
  }
  return { roundEvents, matched, boundaryComplete };
}

function LogMark({ event }: { event: GameEvent }) {
  const id = event.cause?.replace(/^thirds-|^twist-/, '') ?? '';
  const family = event.cause?.startsWith('thirds-') ? 'event' : 'twist';
  const kind: IconKind = event.type === 'finish' ? 'flag' : ['move', 'warp', 'trip', 'recover', 'score', 'eliminate'].includes(event.type) ? event.type as IconKind : event.type.includes('die') || event.type.includes('dice') ? 'dice' : 'skill';
  return <span className="event-log-mark">{eventVisual(id, family) ? <EventArt id={id} family={family} size={32} /> : <Icon kind={kind} size={23} />}<small>{event.id.toString().padStart(2, '0')}</small></span>;
}

function causeLabel(cause: string) {
  const id = cause.replace(/^thirds-|^twist-/, '');
  const label = CHARACTERS.find(card => card.id === id)?.nameZh ?? TWIST_CARDS.find(card => card.id === id)?.name;
  return label ? `${cause.startsWith('thirds-') ? '特殊赛事 · ' : ''}${label}` : '技能或赛场效果';
}

export const PublicEventConnection = createContext<RoomConnection|null>(null);
export function EventLog({room, focusFilter, onClearFocus}:{room:RoomView; focusFilter?: EventLogFocusFilter | null; onClearFocus?: () => void}) {
  const connection=useContext(PublicEventConnection);
  const [archive,setArchive]=useState<GameEvent[]>([]),[count,setCount]=useState(18),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const [focusedOnly,setFocusedOnly]=useState(true);
  const autoLoadedFor=useRef<string>('');
  const latest=room.logs.at(-1)?.id??0;
  useEffect(()=>{if(archive.length&&(archive.at(-1)?.id??0)>latest){setArchive([]);setCount(18);}},[latest]);
  useEffect(()=>{if(focusFilter)setFocusedOnly(true);},[focusFilter]);
  const events=useMemo(()=>[...new Map([...archive,...room.logs].map(event=>[event.id,event])).values()].sort((a,b)=>a.id-b.id),[archive,room.logs]);
  const load=async()=>{
    if(!connection?.readEvents||loading)return;setLoading(true);setError('');
    try{
      const all:GameEvent[]=[...archive];let cursor=archive.at(-1)?.id??0,target=latest,first=true;
      do{
        const batch=await connection.readEvents(cursor);
        if(!validatePublicEventBatch(batch)||batch.afterId!==cursor||(!batch.events.length&&cursor<target))throw Error('公开记录尚未同步完整，请稍后重试。');
        if(first){target=batch.latestId;first=false;}
        if(batch.latestId<target)throw Error('已进入新一局，请重新读取记录。');
        all.push(...batch.events.filter(event=>event.id<=target));cursor=batch.events.at(-1)?.id??cursor;
      }while(cursor<target);
      setArchive(all);setCount(Math.max(60,count));
    }catch(cause){setError(cause instanceof Error?cause.message:'记录读取失败，请重试。');}finally{setLoading(false);}
  };
  const focusResult = useMemo(() => focusFilter ? filterRoundCategoryEvents(events, room, focusFilter) : null, [events, room, focusFilter]);
  const matchedIds = useMemo(() => new Set(focusResult?.matched.map(e => e.id) ?? []), [focusResult]);
  useEffect(()=>{
    if(!focusFilter || !connection?.readEvents || loading)return;
    const key=`${focusFilter.round}:${focusFilter.playerId}:${focusFilter.category}`;
    if(autoLoadedFor.current===key)return;
    const needsArchive = !focusResult?.boundaryComplete || (focusResult?.matched.length ?? 0) === 0;
    if(needsArchive && latest>(archive.at(-1)?.id??0)){
      autoLoadedFor.current=key;
      void load();
    }
  },[focusFilter, focusResult?.boundaryComplete, focusResult?.matched.length, latest, archive.length, connection, loading]);
  const visibleEvents = focusFilter && focusedOnly
    ? [...(focusResult?.matched ?? [])].reverse()
    : events.slice(-count).reverse();
  return <section className="event-log">
    <h2>赛场播报 <span>最新在前</span></h2>
    {focusFilter && <div className="event-log-focus-bar" data-testid="event-log-focus" role="status">
      <span><strong>{focusFilter.label}</strong>（{loading && !focusResult?.boundaryComplete ? '正在补齐该场记录…' : `命中 ${focusResult?.matched.length ?? 0} 条`}）</span>
      <div className="event-log-focus-actions">
        <button type="button" className="text-button" onClick={() => setFocusedOnly(value => !value)}>{focusedOnly ? '查看全部记录' : '仅看命中条目'}</button>
        {onClearFocus && <button type="button" className="text-button" onClick={onClearFocus}>清除定位</button>}
      </div>
    </div>}
    <ol aria-label="完整事件记录">{visibleEvents.map(event=><li key={event.id} className={matchedIds.has(event.id) ? 'is-focused-event' : undefined}><LogMark event={event} /><div><p>{event.text}</p>{event.cause&&<small>原因：{causeLabel(event.cause)}</small>}{!!event.grantedPowerIds?.length&&<small>获得能力：{event.grantedPowerIds.map(id=>CHARACTERS.find(card=>card.id===id)?.nameZh??'公开能力').join('、')}</small>}{event.grantDuration&&<small>时效：{{race:'至本场结束','next-turn':'至下次自身回合开始','source-change':'随复制目标变化'}[event.grantDuration]}</small>}</div></li>)}{!visibleEvents.length&&<li><p>{focusFilter && focusedOnly ? (loading ? '正在补齐历史公开记录…' : '本场记录窗口中未找到该分类条目，可切换「查看全部记录」或读取完整记录。') : '发令枪还没响，大家蓄势待发。'}</p></li>}</ol>
    <div className="event-log-actions">{connection?.readEvents&&latest>18&&latest>(archive.at(-1)?.id??0)&&<button className="text-button" disabled={loading} onClick={()=>void load()}>{loading?'读取中…':archive.length?'补齐本局公开记录':'读取本局完整公开记录'}</button>}{(!focusFilter||!focusedOnly)&&events.length>count&&<button className="text-button" onClick={()=>setCount(value=>value+60)}>显示更早记录（{Math.min(count,events.length)} / {events.length}）</button>}</div>
    {error&&<p role="alert" className="form-error">{error}</p>}
  </section>;
}
