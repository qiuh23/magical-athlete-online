import { useEffect, useRef, useState, type ReactNode } from 'react';
import { enabledCharacterIds, racersPerPlayer } from '../../shared/room-config.js';
import { matchRaceCount } from '../../shared/competition.js';
import type { GameAction, RoomView } from '../../shared/types.js';
import { Avatar } from '../avatars.js';
import { EditionBadge, characterTimingTags, useCharacterFilter } from '../CharacterFilters.js';
import { Icon } from '../Icons.js';
import { PortraitScene, portraitStyle } from '../PortraitScene.js';
import { TrackPreview } from '../TrackPreview.js';
import type { RenderSelectionBar } from '../chrome/RoomShell.js';
import type { UiViewModel } from '../ui/ui-viewmodel.js';
import { Button, characters, characterName, findCharacter, type ShowCharacter } from './RoomSubpanels.js';

interface SelectionPhaseProps {
  vm: UiViewModel;
  room: RoomView;
  act: (action: GameAction) => void;
  onDetail: ShowCharacter;
  renderBar: RenderSelectionBar;
}

const SELECTION_ORDER_BADGES = [
  { index: 1, numeral: '①', short: '先', label: '先行动' },
  { index: 2, numeral: '②', short: '后', label: '后行动' },
] as const;
type SelectionOrderBadge = typeof SELECTION_ORDER_BADGES[number];

export function CharacterCard({ id, selected, inspected, disabled, onChoose, onDetail, onInspect, onHover, used, orderBadge }: {
  id: string;
  selected?: boolean;
  inspected?: boolean;
  disabled?: boolean;
  onChoose: () => void;
  onDetail: ShowCharacter;
  onInspect?: () => void;
  onHover: (hovering: boolean) => void;
  used?: boolean;
  orderBadge?: SelectionOrderBadge;
}) {
  const name = characterName(id);
  const number = String(characters.findIndex(card => card.id === id) + 1).padStart(3, '0');
  const canChoose = !disabled && !used;
  return <article data-character-id={id} className={`character-card${selected ? ' selected' : ''}${inspected ? ' is-inspected' : ''}${used ? ' used' : ''}`} style={portraitStyle(id)}
    onPointerEnter={event => { if (event.pointerType === 'mouse') onHover(true); }}
    onPointerLeave={event => { if (event.pointerType === 'mouse') onHover(false); }}
    onFocus={onInspect} onClick={onInspect}>
    <button type="button" className="character-card-main character-pick" disabled={!canChoose} onClick={onChoose}
      aria-label={`${selected ? '取消选择' : '选择'}${name}`} aria-pressed={!!selected} />
    <div className="character-stage">
      <span className="card-print-line" aria-hidden="true"><span className="card-number-badge">#{number}</span></span>
      <PortraitScene id={id} />
      {used ? <span className="used-label">已上场</span> : orderBadge
        ? <span className={`selected-order-badge is-slot-${orderBadge.index}`} aria-label={orderBadge.label}>{orderBadge.numeral}<span> {orderBadge.short}</span></span>
        : selected && <span className="selected-tick" aria-hidden="true">✓</span>}
      <button type="button" className="character-card-info detail-button" onClick={() => onDetail(id)} aria-label={`查看${name}完整详情与裁定`} title="查看完整详情与裁定"><Icon kind="info" size={14} /></button>
    </div>
    <div className="character-copy"><h3>{name}</h3></div>
  </article>;
}

export function CharacterSpotlight({ id, orderBadge, used, selected, onDetail, onStep }: {
  id: string; orderBadge?: SelectionOrderBadge; used?: boolean; selected: boolean; onDetail: ShowCharacter; onStep?: (delta: -1 | 1) => void;
}) {
  const character = findCharacter(id);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  return <section className="selection-inspector" aria-label="角色能力" data-inspected-id={id} style={portraitStyle(id)}
    onTouchStart={event => { const touch = event.touches[0]; swipeStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null; }}
    onTouchEnd={event => {
      const start = swipeStart.current, touch = event.changedTouches[0];
      swipeStart.current = null;
      if (!start || !touch || !onStep) return;
      const dx = touch.clientX - start.x, dy = touch.clientY - start.y;
      if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.4) onStep(dx < 0 ? 1 : -1);
    }}>
    <div className="spotlight-stage"><PortraitScene id={id} /></div>
    <div className="spotlight-copy">
      <div className="spotlight-heading">
        <div className="spotlight-identity">
          <h2>{characterName(id)}</h2>
          {character && <span lang="en">{character.nameEn}</span>}
        </div>
        <div className="spotlight-controls">
          {onStep && <>
            <button type="button" className="spotlight-step" onClick={() => onStep(-1)} aria-label="上一位角色" title="上一位角色">‹</button>
            <button type="button" className="spotlight-step" onClick={() => onStep(1)} aria-label="下一位角色" title="下一位角色">›</button>
          </>}
          <button type="button" className="spotlight-ruling" onClick={() => onDetail(id)} aria-label={`查看${characterName(id)}裁定`}>裁定 <Icon kind="info" size={14} /></button>
        </div>
      </div>
      <div className="spotlight-meta">
        {characterTimingTags(character).slice(0, 2).map(tag => <span className="spotlight-chip" key={tag.bucket}>{tag.label}</span>)}
        {(character?.edition ?? 'original') !== 'original' && <EditionBadge compact character={character} />}
        {used ? <span className="spotlight-chip">已上场</span> : selected && <span className={`spotlight-chip is-selected${orderBadge ? ` is-slot-${orderBadge.index}` : ''}`}>{orderBadge ? `${orderBadge.numeral} ${orderBadge.label}` : '已选 ✓'}</span>}
      </div>
      <p key={id} className="spotlight-ability">{character?.ability}</p>
    </div>
  </section>;
}

export function SelectionWorkspace({ ids, selectedIds, usedIds, ordered, disabled, maxPicks, variant, onChoose, onDetail, action }: {
  ids: readonly string[];
  selectedIds: readonly string[];
  usedIds?: ReadonlySet<string>;
  ordered?: boolean;
  disabled?: boolean;
  maxPicks?: number;
  variant: 'draft' | 'practice' | 'selection';
  onChoose: (id: string) => void;
  onDetail: ShowCharacter;
  action?: (inspect: (id: string) => void) => ReactNode;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const activeHover = hoveredId && ids.includes(hoveredId) ? hoveredId : null;
  const activeInspection = inspectedId && (ids.includes(inspectedId) || selectedIds.includes(inspectedId)) ? inspectedId : null;
  const focusedId = activeHover ?? activeInspection ?? selectedIds.at(-1) ?? ids.find(id => !usedIds?.has(id)) ?? ids[0];
  const slotOf = (id: string) => ordered ? SELECTION_ORDER_BADGES[selectedIds.indexOf(id)] : undefined;
  const inspect = (id: string) => { setHoveredId(null); setInspectedId(id); };
  const stepFocused = ids.length > 1 ? (delta: -1 | 1) => {
    const current = focusedId ? ids.indexOf(focusedId) : -1;
    const nextIndex = current < 0 ? 0 : (current + delta + ids.length) % ids.length;
    inspect(ids[nextIndex]!);
  } : undefined;
  const poolClass = variant === 'practice' ? ' practice-pool' : variant === 'selection' ? ' hand-selection' : '';
  const horizontalClass = variant !== 'practice' && ids.length > 12 ? ' is-horizontal-roster' : '';

  return <div className={`selection-workspace is-${variant}${ordered ? ' duo-selection' : ''}`} aria-label={variant === 'practice' ? '练习角色牌池' : undefined} role={variant === 'practice' ? 'region' : undefined}>
    <div className="selection-roster">
      {ids.length > 0 ? <div className={`character-grid${poolClass}${horizontalClass}`}>{ids.map(id => {
        const selected = selectedIds.includes(id);
        return <CharacterCard key={id} id={id} selected={selected} inspected={focusedId === id} used={usedIds?.has(id)} orderBadge={slotOf(id)}
          disabled={disabled || (!selected && maxPicks !== undefined && selectedIds.length >= maxPicks)}
          onChoose={() => onChoose(id)} onDetail={onDetail} onInspect={() => inspect(id)}
          onHover={hovering => setHoveredId(previous => hovering ? id : previous === id ? null : previous)} />;
      })}</div> : <p className="selection-empty" role="status">没有符合筛选条件的角色</p>}
    </div>
    <div className="selection-side">
      {focusedId && <CharacterSpotlight id={focusedId} selected={selectedIds.includes(focusedId)} used={usedIds?.has(focusedId)} orderBadge={slotOf(focusedId)} onDetail={onDetail} onStep={stepFocused} />}
      {action?.(inspect)}
    </div>
  </div>;
}

export function SelectedTray({ ids, max, disabled, onRemove, onDetail, emptyText }: { ids: readonly string[]; max: number; disabled?: boolean; onRemove: (id: string) => void; onDetail: ShowCharacter; emptyText?: string }) {
  return <div className="selected-tray" data-testid="selected-tray" aria-label={`已选角色托盘，${ids.length} / ${max}`}>
    {ids.length === 0 ? <span className="selected-tray-empty">{emptyText ?? `已选 0 / ${max}`}</span> : ids.map(id => <span key={id} className="selected-tray-chip" data-selected-id={id}>
      <button type="button" className="selected-tray-avatar" onClick={() => onDetail(id)} aria-label={`查看已选角色${characterName(id)}详情`} title={characterName(id)}><Avatar id={id} /><span>{characterName(id)}</span></button>
      {!disabled && <button type="button" className="selected-tray-remove" onClick={() => onRemove(id)} aria-label={`移除已选角色${characterName(id)}`} title="移除">×</button>}
    </span>)}
  </div>;
}

export function DraftView({ room, vm, act, onDetail, renderBar }: SelectionPhaseProps) {
  const [pick, setPick] = useState<string | null>(null);
  const draft = room.draft;
  const market = draft?.market ?? [];
  const { filter, toggle, controls } = useCharacterFilter({ collapsible: true, totalCount: market.length });
  const currentId = draft?.order[draft.cursor];
  const current = room.players.find(p => p.id === currentId);
  const self = vm.roleState.isSpectator ? undefined : room.players.find(player => player.id === room.selfId);
  const mine = !!self && currentId === self.id;
  const canAct = mine && vm.turnAuthority.canActInSelection;
  const label = !mine ? `等 ${current?.name ?? '运动员'}` : canAct ? '轮到你挑' : `轮到你挑 · ${vm.turnAuthority.blockedLabel}`;
  useEffect(() => setPick(null), [draft?.cursor, draft?.batch]);
  const visibleCards = filter(market);
  const draftStatus = self?.hand?.length ? <section className="draft-my-team" aria-label="已选队伍">
    <strong>已选 {self.hand.length}</strong>
    {self.hand.map(id => <button type="button" key={id} onClick={() => onDetail(id)} aria-label={`查看已选角色${characterName(id)}详情`}><Avatar id={id} />{characterName(id)}</button>)}
  </section> : <div className="draft-order" role="region" aria-label="选秀顺序" tabIndex={0}>
    {draft?.order.map((id, index) => <span key={`${id}-${index}`} className={index === draft.cursor ? 'active' : index < draft.cursor ? 'done' : ''}>{room.players.find(p => p.id === id)?.name}{index < draft.cursor ? ' ✓' : ''}</span>)}
  </div>;
  return <>
    {renderBar({ label, yourTurn: canAct, deadline: room.deadline,
      status: draftStatus, filterToggle: toggle(visibleCards.length), filters: controls })}
    <SelectionWorkspace key={draft?.batch} ids={visibleCards} selectedIds={pick ? [pick] : []} variant="draft" disabled={!canAct}
      onChoose={id => setPick(pick === id ? null : id)} onDetail={onDetail} action={mine ? () => <div className="sticky-action draft-action">
        <SelectedTray ids={pick ? [pick] : []} max={1} disabled={!canAct} onRemove={() => setPick(null)} onDetail={onDetail} emptyText="点卡预选" />
        <Button disabled={!canAct || !pick} onClick={() => { if (canAct && pick) act({ type: 'draft', characterId: pick }); }}>确认选择</Button>
      </div> : undefined} />
  </>;
}
export function PracticeTeamView({ room, vm, act, onDetail, renderBar }: SelectionPhaseProps) {
  const { filter, controls } = useCharacterFilter();
  const readOnly = vm.roleState.isSpectator;
  const canAct = !readOnly && vm.turnAuthority.canActInSelection;
  const allowed = new Set(enabledCharacterIds(room.config, room.characterPool, room.mode === 'practice'));
  const visibleCards = filter(characters.map(character => character.id).filter(id => allowed.has(id)));
  const [picked, setPicked] = useState<string[]>([]);
  const targetCount = matchRaceCount(room);
  const toggle = (id: string) => setPicked(previous => previous.includes(id) ? previous.filter(value => value !== id) : previous.length < targetCount ? [...previous, id] : previous);
  return <>
    {renderBar({ label: readOnly ? '观战选角' : `挑 ${targetCount} 位出战`, yourTurn: canAct })}
    {controls}
    <SelectionWorkspace ids={visibleCards} selectedIds={picked} variant="practice" disabled={!canAct} maxPicks={targetCount}
      onChoose={toggle} onDetail={onDetail} action={readOnly ? undefined : () => <div className="sticky-action is-tray-action">
      <div className="sticky-tray-meta">
        <SelectedTray ids={picked} max={targetCount} disabled={!canAct} onRemove={id => setPicked(previous => previous.filter(value => value !== id))} onDetail={onDetail} emptyText="点卡预选" />
      </div>
      <div className="practice-team-actions">
        <span role="status">已选 {picked.length} / {targetCount}</span>
        <Button secondary disabled={!canAct || !picked.length} onClick={() => setPicked([])}>清空</Button>
        <Button disabled={!canAct || picked.length !== targetCount} onClick={() => canAct && act({ type: 'practice-team', characterIds: picked })}>确认练习阵容</Button>
      </div>
    </div>} />
  </>;
}

export function SelectionView({ room, vm, act, onDetail, renderBar }: SelectionPhaseProps) {
  const self = vm.roleState.isSpectator ? undefined : room.players.find(p => p.id === room.selfId);
  const canAct = !!self && !self.selected && vm.turnAuthority.canActInSelection;
  const count = racersPerPlayer(room.players.length, room.config);
  const cards = self?.hand ?? [];
  const { filter, toggle: filterToggle, controls } = useCharacterFilter({ collapsible: true, totalCount: cards.length });
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => setPicked([]), [room.round]);
  const toggle = (id: string) => setPicked(previous => previous.includes(id) ? previous.filter(value => value !== id) : count === 1 ? [id] : previous.length < count ? [...previous, id] : previous);
  const progress = <div className="selection-progress" role="region" aria-label="玩家锁定状态" tabIndex={0}>{room.players.map(player => <span key={player.id} className={player.selected ? 'locked' : ''}><i style={{ background: player.color }} />{player.name}<strong aria-label={player.selected ? '已锁定' : '思考中'}>{player.selected ? '✓' : '…'}</strong></span>)}</div>;
  const round = Math.max(1, room.round);
  if (!self) return <>
    {renderBar({ label: `第 ${round} 场 · 等待锁定`, deadline: room.deadline, status: progress })}
    <TrackPreview room={room} />
  </>;

  const ordered = self.selected ? self.selection ?? [] : picked;
  const used = new Set(self.used);
  const visibleCards = filter(cards).sort((a, b) => Number(used.has(a)) - Number(used.has(b)));
  const lockButton = <Button disabled={!canAct || picked.length !== count} onClick={() => canAct && act({ type: 'select', characterIds: picked })}>{self.selected ? '已锁定 · 等待其他玩家' : '锁定上场角色'}</Button>;
  const slot = ({ index, label }: SelectionOrderBadge, inspect: (id: string) => void) => {
    const cid = ordered[index - 1];
    return <div className={`duo-slot${cid ? ' is-filled' : ''}`} data-slot={index === 1 ? 'first' : 'second'}>
      <span className={`duo-slot-number is-slot-${index}`} aria-hidden="true">{index}</span>
      {cid ? <>
        <button type="button" className="duo-slot-avatar" onClick={() => inspect(cid)} aria-label={`查看${label}角色${characterName(cid)}能力`} title={characterName(cid)}><Avatar id={cid} /><strong>{characterName(cid)}</strong></button>
        {canAct && <button type="button" className="selected-tray-remove" onClick={() => toggle(cid)} aria-label={`移出${label}角色${characterName(cid)}`}>×</button>}
      </> : <span className="duo-slot-empty">{label}</span>}
    </div>;
  };
  return <>
    {renderBar({ label: `第 ${round}/${matchRaceCount(room)} 场 · ${self.selected ? '已锁定' : `选 ${count} 位`}`,
      yourTurn: canAct, deadline: room.deadline, status: progress, filterToggle: filterToggle(visibleCards.length), filters: controls })}
    <TrackPreview room={room} />
    <SelectionWorkspace key={room.round} ids={visibleCards} selectedIds={ordered} usedIds={used} ordered={count === 2}
      variant="selection" disabled={!canAct} maxPicks={count === 2 ? count : undefined}
      onChoose={toggle} onDetail={onDetail} action={inspect => count === 2 ? <div className="sticky-action duo-selection-action">
        <section className="selection-order" aria-label="本场行动顺序" data-testid="duo-selection-slots">
          <div className="duo-slot-row" aria-live="polite" aria-atomic="true">
            {slot(SELECTION_ORDER_BADGES[0], inspect)}
            <Button secondary className="duo-swap-button" aria-label="交换行动顺序" title="交换行动顺序" disabled={!canAct || ordered.length !== 2} onClick={() => setPicked(previous => [...previous].reverse())}><Icon kind="swap" size={18} /></Button>
            {slot(SELECTION_ORDER_BADGES[1], inspect)}
          </div>
        </section>
        <div className="selection-confirm"><span>已选 {ordered.length}/2</span>{lockButton}</div>
      </div> : <div className="sticky-action single-selection-action">
        <SelectedTray ids={ordered} max={1} disabled={!canAct} onRemove={toggle} onDetail={onDetail} emptyText="点卡预选" />{lockButton}
      </div>} />
  </>;
}
