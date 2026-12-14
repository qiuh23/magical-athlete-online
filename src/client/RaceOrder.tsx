import { useCallback, useRef, useState, type CSSProperties } from 'react';
import type { PlayerView, Racer, RoomView } from '../shared/types.js';
import { CHARACTERS } from '../shared/characters.js';
import { Avatar } from './avatars.js';
import { currentController } from './character-context.js';
import { Icon } from './Icons.js';
import { useStagePopover } from './useStagePopover.js';

/** Turn sequence focuses on who acts now, who is next, and trip/out states.
 * Cumulative player scores are deduplicated per player and strictly read from
 * the playback-synchronized `room` (`showing`) so future points never spoil. */
export function RaceOrder({ open: controlledOpen, onOpenChange, room, racers, order, activeId, onDetail, defaultOpen = false }: {
  open?: boolean; onOpenChange?: (open: boolean) => void;
  room: RoomView; racers: Racer[]; order?: string[]; activeId?: string;
  defaultOpen?: boolean;
  onDetail: (id: string, racerId?: string) => void;
}) {
  const ordered = (order ?? racers.map(racer => racer.id)).flatMap(id => {
    const racer = racers.find(value => value.id === id);
    return racer ? [racer] : [];
  });
  const activeIndex = activeId ? ordered.findIndex(racer => racer.id === activeId) : -1;
  const activeRacer = activeIndex >= 0 ? ordered[activeIndex] : undefined;
  const turnDirection = (room.trackState?.event as { direction?: number } | undefined)?.direction === -1 ? -1 : 1;
  const hasTurnOverride = !!activeRacer?.flags?.extraTurn || Number(activeRacer?.flags?.wurstiiExtraTurns ?? 0) > 0;
  let nextId: string | undefined;
  if (activeIndex >= 0 && ordered.length > 1 && !hasTurnOverride) {
    for (let offset = 1; offset < ordered.length; offset++) {
      const candidate = ordered[(activeIndex + offset * turnDirection + ordered.length) % ordered.length]!;
      if (!candidate.eliminated && !candidate.finished) {
        nextId = candidate.id;
        break;
      }
    }
  }
  const seenOwners = new Set<string>();
  const playerTotals: PlayerView[] = [];
  for (const racer of ordered) {
    const owner = currentController(room, racer);
    if (owner && !seenOwners.has(owner.id)) {
      seenOwners.add(owner.id);
      playerTotals.push(owner);
    }
  }
  for (const player of room.players) {
    if (!seenOwners.has(player.id)) {
      seenOwners.add(player.id);
      playerTotals.push(player);
    }
  }
  playerTotals.sort((a, b) => a.seat - b.seat);

  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const open = controlledOpen ?? localOpen;
  const setOpen = useCallback((value: boolean) => {
    if (controlledOpen === undefined) setLocalOpen(value);
    onOpenChange?.(value);
  }, [controlledOpen, onOpenChange]);
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useStagePopover(open, group, trigger, setOpen);
  const entries = ordered.flatMap((racer, index) => {
    const owner = currentController(room, racer);
    if (!owner) return [];
    const name = CHARACTERS.find(card => card.id === racer.characterId)?.nameZh ?? racer.characterId;
    const status = racer.eliminated ? '出局' : racer.finished ? racer.rank ? `第${racer.rank}名` : '完赛' : racer.tripped ? '绊倒' : undefined;
    const isActive = activeId === racer.id;
    const isNext = !isActive && nextId === racer.id;
    const isSelf = owner.id === room.selfId && room.role !== 'spectator';
    const label = `${name}，基础顺序${index + 1}，${owner.seat + 1}号${isSelf ? '你' : owner.name}，累计${owner.score}分${isActive ? '，当前行动' : isNext ? '，下一位' : ''}${status ? `，${status}` : ''}`;
    return [{ racer, owner, name, status, isActive, isNext, isSelf, label }];
  });
  const current = entries.find(entry => entry.isActive) ?? entries.find(({ racer }) => !racer.eliminated && !racer.finished);
  const next = entries.find(entry => entry.isNext);
  const orderLabel = `本场基础行动顺序与玩家累计积分。${entries.map(entry => entry.label).join('；')}。${playerTotals.map(player => `${player.seat + 1}号${player.name}累计${player.score}分`).join('；')}`;
  const avatar = ({ racer, owner, isSelf }: typeof entries[number]) => <span className={`floating-avatar-ring${isSelf ? ' is-self' : ''}`} style={{ '--player-color': owner.color } as CSSProperties}>
    <span className="floating-avatar"><Avatar id={racer.characterId} /></span>
  </span>;
  return <div ref={group} className="race-order-dock">
    <button ref={trigger} type="button" className="race-order-toggle" data-testid="race-order-toggle" aria-expanded={open} aria-label={orderLabel}
      title="本场行动顺序与累计积分" onClick={() => setOpen(!open)}>
      {current && avatar(current)}{next && <><Icon kind="arrow" size={14} />{avatar(next)}</>}<Icon kind="expand" size={14} />
    </button>
    {open && <div className="floating-racers is-popover" aria-label="本场基础行动顺序与玩家累计积分">
      <div className="race-order-sequence" role="group" aria-label="行动顺序">{entries.map(entry => {
        const { racer, owner, name, status, isActive, isNext, isSelf, label } = entry;
        return <button type="button" className={`floating-racer${isActive ? ' is-active' : ''}${isNext ? ' is-next' : ''}${racer.eliminated ? ' is-out' : ''}`}
          key={racer.id} data-racer-id={racer.id} data-next={isNext ? 'true' : undefined} style={{ '--player-color': owner.color } as CSSProperties}
          aria-label={`${label}，查看技能`} title={name} onClick={() => onDetail(racer.characterId, racer.id)}>
          {avatar(entry)}
          <span className="floating-racer-cue" aria-hidden="true">{isActive ? '行动' : isNext ? '下位' : status ?? (isSelf ? '你' : `${owner.seat + 1}号`)}</span>
        </button>;
      })}</div>
      {playerTotals.length > 0 && <div className="race-order-scores" data-testid="race-order-scores" aria-label="玩家累计总分">
        {playerTotals.map(player => <span key={player.id} className={`race-order-score-chip ${player.id === room.selfId ? 'is-self' : ''}`} data-player-score-id={player.id} style={{ '--player-color': player.color } as CSSProperties} aria-label={`${player.seat + 1}号${player.id === room.selfId ? '你' : player.name}，累计${player.score}分`}>
          <i aria-hidden="true" />
          <small>{player.seat + 1}号{player.id === room.selfId ? '·你' : ''}</small>
          <span>{player.score}<small>分</small></span>
        </span>)}
      </div>}
    </div>}
  </div>;
}
