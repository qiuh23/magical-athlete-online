import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { TRACKS } from '../shared/tracks.js';
import type { Racer, RoomView } from '../shared/types.js';
import { buildChoiceTargetMap, extractOptionNode, extractOptionRacerId, layoutMinimapChoiceNodes } from './choice-interaction.js';
import { Icon } from './Icons.js';
import { PortalLegend, PortalMapMarkers } from './PortalGuide.js';
import type { PresentationBeat } from './presentation.js';
import type { PresentationClock } from './presentation-clock.js';
import { activeMechanismLayout } from './scene/mechanisms/layout.js';
import { boardPoint, TILE, trackConnections, trackSvgLayout } from './scene/math.js';
import { useStagePopover } from './useStagePopover.js';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const ease = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;

export function RaceMinimap({ open: controlledOpen, onOpenChange, deferAutoOpen, clock, paused, room, racers, active, beat, startedAt, durationMs, reducedMotion, selectedOptionId, choiceBusy, onSelectOption }: {
  deferAutoOpen?: boolean; open?: boolean; onOpenChange?: (open: boolean) => void;
  clock: PresentationClock; paused: boolean; room: RoomView; racers: Racer[]; active?: string;
  beat?: PresentationBeat; startedAt: number; durationMs: number; reducedMotion: boolean;
  selectedOptionId?: string; choiceBusy: boolean; onSelectOption: (optionId: string) => void;
}) {
  const targets = buildChoiceTargetMap(room, racers);
  const choiceId = targets.isInteractive && (targets.nodeOptions.size > 0 || targets.racerOptions.size > 0)
    && room.pending?.kind !== 'track-branch' ? room.pending?.id : undefined;
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = useCallback((value: boolean) => {
    if (controlledOpen === undefined) setLocalOpen(value);
    onOpenChange?.(value);
  }, [controlledOpen, onOpenChange]);
  const lastChoice = useRef<string>(undefined);
  const autoOpenedChoices = useRef(new Set<string>());
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useStagePopover(open, group, trigger, setOpen);
  useEffect(() => {
    if (choiceId && !deferAutoOpen && !autoOpenedChoices.current.has(choiceId)) {
      autoOpenedChoices.current.add(choiceId);
      setOpen(true);
    } else if (open && !choiceId && lastChoice.current) {
      setOpen(false);
    }
    lastChoice.current = choiceId;
  }, [choiceId, deferAutoOpen, open, setOpen]);
  const pickedOption = targets.choice?.options.find(option => option.id === selectedOptionId);
  const targetRacer = pickedOption ? racers.find(racer => racer.id === extractOptionRacerId(pickedOption, racers)) : undefined;
  const targetNode = pickedOption && targets.choice ? extractOptionNode(pickedOption, targets.choice, room.track) : undefined;
  const pick = (id: string) => {
    onSelectOption(id);
    setOpen(false);
  };
  const [tick, setTick] = useState(1);
  useEffect(() => {
    if (reducedMotion || !beat?.motions.length) { setTick(1); return; }
    let animation: number;
    const update = () => { const value = clamp((clock.now() - startedAt) / Math.max(1, durationMs), 0, 1); setTick(value); if (value < 1 && !paused) animation = requestAnimationFrame(update); };
    update(); return () => cancelAnimationFrame(animation);
  }, [beat?.key, startedAt, durationMs, reducedMotion, paused, clock]);
  const topology = !!TRACKS[room.track].nodes || activeMechanismLayout(room.track).lift > 0;
  const mapLayout = useMemo(() => trackSvgLayout(room.track, 220, 104, 24), [room.track]);
  const mapPoint = (position: number) => { if (topology) return mapLayout.point(position); const point = boardPoint(position, false, room.track); return { x: 32 + (point[0] / TILE + 7.5) * 10.3, y: 28 + (point[2] / TILE + 1.5) * 15 }; };
  const currentPosition = (racer: Racer) => {
    const motion = beat?.motions.find(value => value.racerId === racer.id);
    if (!motion) return racer.position;
    if (beat?.kind !== 'move') return tick < .5 ? motion.from : motion.to;
    const step = ease(clamp((tick - .06) / .88, 0, 1)) * Math.max(0, motion.path.length - 1);
    const at = Math.min(motion.path.length - 1, Math.floor(step));
    return topology ? motion.path[at] ?? motion.from : lerp(motion.path[at] ?? motion.from, motion.path[Math.min(at + 1, motion.path.length - 1)] ?? motion.to, step - at);
  };
  const currentMapPoint = (racer: Racer) => {
    const motion = beat?.motions.find(value => value.racerId === racer.id);
    if (!topology || !motion || beat?.kind !== 'move') return mapPoint(currentPosition(racer));
    const step = ease(clamp((tick - .06) / .88, 0, 1)) * Math.max(0, motion.path.length - 1), at = Math.floor(step);
    const first = mapPoint(motion.path[at] ?? motion.to), second = mapPoint(motion.path[Math.min(at + 1, motion.path.length - 1)] ?? motion.to);
    return { x: lerp(first.x, second.x, step - at), y: lerp(first.y, second.y, step - at) };
  };
  const ownsRacer = (racer: Racer) => room.role !== 'spectator' && racer.playerId === room.selfId;
  const ownRacers = racers.filter(ownsRacer);
  const positionLabels = ownRacers.map(racer => racer.eliminated ? '出' : racer.finished ? '终' : String(Math.round(currentPosition(racer))));
  const mapLabel = positionLabels.length ? `赛道小地图，你的位置：${positionLabels.map(position => position === '终' ? '已完赛' : position === '出' ? '已出局' : position + '格').join('、')}` : '赛道小地图';
  const toggle = <button ref={trigger} type="button" className="minimap-toggle" data-testid="minimap-toggle"
    aria-expanded={open} aria-label={mapLabel} onClick={() => setOpen(!open)}><Icon kind="map" size={18} />{positionLabels.length > 0 && <span>{positionLabels.join('·')}</span>}</button>;
  if (!open) return <div ref={group} className="race-minimap">{toggle}</div>;
  const visibleRacers = racers.filter(racer => !racer.eliminated);
  const mapRacers = visibleRacers.map(racer => ({ racer, point: currentMapPoint(racer), cell: mapPoint(currentPosition(racer)) }));
  const markers = mapRacers.map(({ racer, point, cell }) => {
    const peers = mapRacers.filter(other => Math.hypot(other.cell.x - cell.x, other.cell.y - cell.y) < .1);
    const index = peers.findIndex(other => other.racer.id === racer.id);
    const cols = Math.min(3, peers.length), rows = Math.ceil(peers.length / cols);
    return {
      racer, point, shared: peers.length > 1, option: targets.racerOptions.get(racer.id),
      x: point.x + (index % cols - (cols - 1) / 2) * 14,
      y: point.y + (Math.floor(index / cols) - (rows - 1) / 2) * 14,
    };
  }).sort((first, second) => Number(ownsRacer(first.racer)) - Number(ownsRacer(second.racer)));
  const nodeMarkers = layoutMinimapChoiceNodes(targets.nodeOptions, mapPoint);
  const originRacer = targets.choice?.kind === 'thirds-swap-first'
    ? undefined
    : targets.choice?.kind === 'thirds-swap-second'
      ? racers.find(racer => racer.id === targets.choice?.originRacerId)
      : targets.actorRacer;
  const actorPin = originRacer && (markers.find(marker => marker.racer.id === originRacer.id) ?? mapPoint(originRacer.position));
  const targetPin = targetRacer ? markers.find(marker => marker.racer.id === targetRacer.id) ?? mapPoint(targetRacer.position)
    : targetNode === undefined ? undefined : nodeMarkers.find(marker => marker.node === targetNode) ?? mapPoint(targetNode);
  const pickNearest = (id: string, event: MouseEvent<SVGElement>) => {
    if (choiceBusy) return;
    const matrix = event.currentTarget.ownerSVGElement?.getScreenCTM();
    if (matrix && event.detail) {
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      let distance = Infinity;
      for (const marker of [...nodeMarkers, ...markers]) {
        if (!marker.option) continue;
        const next = Math.hypot(marker.x - point.x, marker.y - point.y);
        if (next >= distance) continue;
        id = marker.option.id;
        distance = next;
      }
    }
    pick(id);
  };
  const pickDirect = (id: string, event: MouseEvent<SVGElement>) => {
    event.stopPropagation();
    if (choiceBusy) return;
    pick(id);
  };
  const hitProps = (id: string) => ({
    'data-choice-target': id,
    'data-choice-selected': selectedOptionId === id ? 'true' : undefined,
    role: 'button',
    tabIndex: choiceBusy ? -1 : 0,
    'aria-disabled': choiceBusy,
    'aria-label': targets.choice?.options.find(option => option.id === id)?.label,
    onClick: (event: MouseEvent<SVGElement>) => pickDirect(id, event),
    onKeyDown: (event: KeyboardEvent<SVGElement>) => {
      if (choiceBusy || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      event.stopPropagation();
      pick(id);
      trigger.current?.focus({ preventScroll: true });
    },
  });
  const ownMarker = (racer: Racer) => ownRacers.length > 1 ? String.fromCharCode(65 + ownRacers.findIndex(value => value.id === racer.id)) : '你';
  const finish = TRACKS[room.track].finish;
  const numberedNodes = [...new Set([0, ...[5, 10, 12, 15, 20, 25, 30].filter(node => node < finish), finish])];
  return <div ref={group} className="race-minimap">{toggle}
    <aside className="board-minimap" data-testid="board-minimap" aria-label="赛道小地图">
      <svg className={`minimap-track${choiceBusy ? ' is-choice-busy' : ''}`} viewBox="0 0 220 104" role="group" aria-label="赛道与选手位置">
        {trackConnections(room.track).map(([from, to]) => { const a = mapPoint(from), b = mapPoint(to); return <g key={`${from}-${to}`}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#d9e5da" strokeWidth={topology ? 9 : 15} strokeLinecap="round" /><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#62877b" strokeWidth={topology ? 4 : 8} strokeLinecap="round" /></g>; })}
        {numberedNodes.map(index => { const point = mapPoint(index), upper = index <= 12; return <g key={index} data-map-node={index}><circle cx={point.x} cy={point.y} r="1.8" fill="#ecf5e8" /><text x={point.x} y={point.y + (upper ? -14 : 18)} textAnchor="middle">{index === 0 ? room.trackState?.reversed ? '终点' : '起点' : index === finish ? room.trackState?.reversed ? '起点' : '终点' : index}</text></g>; })}
        <PortalMapMarkers track={room.track} point={mapPoint}/>
        {nodeMarkers.map(({ node, x, y, anchor, shared }) => shared && <line key={node} className="minimap-choice-node-link" x1={anchor.x} y1={anchor.y} x2={x} y2={y} />)}
        {actorPin && targetPin && <path className="minimap-choice-preview" d={`M ${actorPin.x} ${actorPin.y} Q ${(actorPin.x + targetPin.x) / 2} ${Math.min(actorPin.y, targetPin.y) - 14} ${targetPin.x} ${targetPin.y}`} />}
        {/* Extended touch areas sit below the visible markers so the centres keep priority. */}
        {nodeMarkers.map(({ x, y, option }) => <circle key={option.id} className="minimap-choice-hit" cx={x} cy={y} r="12" data-choice-target="" onClick={event => pickNearest(option.id, event)} />)}
        {markers.map(({ racer, x, y, option }) => option && <circle key={racer.id} className="minimap-choice-hit" cx={x} cy={y} r="12" data-choice-target="" onClick={event => pickNearest(option.id, event)} />)}
        {nodeMarkers.map(({ node, x, y, option, shared }) => <g key={node} className="minimap-choice-marker" transform={`translate(${x},${y})`} {...hitProps(option.id)}>
          <MinimapTargetRing selected={selectedOptionId === option.id} node />
          {shared && <text className="minimap-choice-node-label" x="8" dominantBaseline="central">{node}</text>}
        </g>)}
        {markers.map(({ racer, point, shared, x, y, option }) => {
          const owner = room.players.find(player => player.id === racer.playerId), own = ownsRacer(racer);
          return <g key={racer.id} data-map-racer-id={racer.id} data-position={Math.round(currentPosition(racer))} className={`${own ? 'minimap-self' : ''} ${active === racer.id ? 'minimap-active' : ''}`}>
            {shared && <line x1={point.x} y1={point.y} x2={x} y2={y} stroke={own ? '#b68b23' : '#668675'} strokeWidth="1" opacity=".65" />}
            <g transform={`translate(${x},${y})`} {...(option ? hitProps(option.id) : {})} className={option ? 'minimap-choice-marker' : undefined}>
              {option && <MinimapTargetRing selected={selectedOptionId === option.id} />}
              {own && <circle r="11" fill="#ffd967" fillOpacity=".4" stroke="#c79a2b" strokeWidth="1.2" />}
              {active === racer.id && <circle r={own ? 13 : 9} fill="none" stroke="#216858" strokeWidth="1.8" strokeDasharray="3 2" />}
              <circle r={own ? 8 : 5.7} fill={own ? '#285e54' : owner?.color ?? '#fff'} stroke={own ? '#fff8d8' : '#fff9e6'} strokeWidth={own ? 2 : 1.5} />
              <text className={own ? 'minimap-own-marker' : 'minimap-seat-marker'} textAnchor="middle" dominantBaseline="central">{own ? ownMarker(racer) : (owner?.seat ?? 0) + 1}</text>
            </g>
          </g>;
        })}
      </svg>
      {room.track === 'whirly-world' && <PortalLegend track={room.track} beat={beat} />}
    </aside>
  </div>;
}

function MinimapTargetRing({ selected, node = false }: { selected: boolean; node?: boolean }) {
  return <>
    <circle className="minimap-choice-core-hit" r="12" fill="transparent" />
    {selected && <circle r={node ? 9 : 12} fill="none" stroke="#ffda27" strokeWidth="3" />}
    <circle r={node ? 5.5 : 9.5} fill={node ? 'var(--paper)' : 'none'} stroke="#254de4" strokeWidth="2" />
  </>;
}
