import { CHARACTERS } from '../shared/characters.js';
import { choiceLabelMoveDelta, choiceLabelPointCost, nodeFromOption, PASS_OPTION_IDS, racerFromOptionId, validChoiceNode } from '../shared/choice-preview.js';
import type { TrackId } from '../shared/tracks.js';
import type { PendingChoiceOptionView, PendingChoiceView, Racer, RoomView } from '../shared/types.js';

export function extractOptionRacerId(option: PendingChoiceOptionView, racers: readonly Racer[]) {
  const projected = option.targetRacerId ?? option.racerId;
  return (projected ? racerFromOptionId(projected, racers)?.id : undefined) ?? racerFromOptionId(option.id, racers)?.id;
}

export function extractOptionNode(option: PendingChoiceOptionView, choice: Pick<PendingChoiceView, 'kind'>, track: TrackId) {
  return validChoiceNode(option.targetNode, track) ?? nodeFromOption(option, choice.kind, track);
}

export function buildChoiceTargetMap(room: Pick<RoomView, 'pending' | 'selfId' | 'role' | 'track' | 'pause'>, racers: readonly Racer[]) {
  const choice = room.pending;
  const actorRacer = racers.find(racer => racer.id === choice?.racerId);
  const isInteractive = !!choice && choice.playerId === room.selfId && room.role !== 'spectator' && !room.pause;
  const racerOptions = new Map<string, PendingChoiceOptionView>();
  const nodeOptions = new Map<number, PendingChoiceOptionView>();
  const cellRacerGroups = new Map<number, { racer: Racer; option: PendingChoiceOptionView }[]>();
  if (isInteractive) {
    for (const option of choice.options) {
      const racer = racers.find(value => value.id === extractOptionRacerId(option, racers));
      if (racer && !racerOptions.has(racer.id)) {
        racerOptions.set(racer.id, option);
        const group = cellRacerGroups.get(racer.position) ?? [];
        group.push({ racer, option });
        cellRacerGroups.set(racer.position, group);
      }
      const node = extractOptionNode(option, choice, room.track);
      if (node !== undefined && !nodeOptions.has(node)) nodeOptions.set(node, option);
    }
  }
  return { choice, actorRacer, isInteractive, racerOptions, nodeOptions, cellRacerGroups };
}

type MinimapPoint = { x: number; y: number };

export function layoutMinimapChoiceNodes(nodeOptions: ReadonlyMap<number, PendingChoiceOptionView>, point: (node: number) => MinimapPoint) {
  const groups: { anchor: MinimapPoint; nodes: { node: number; option: PendingChoiceOptionView }[] }[] = [];
  for (const [node, option] of nodeOptions) {
    const anchor = point(node);
    const group = groups.find(({ anchor: other }) => Math.hypot(anchor.x - other.x, anchor.y - other.y) < .5);
    if (group) group.nodes.push({ node, option });
    else groups.push({ anchor, nodes: [{ node, option }] });
  }
  return groups.flatMap(({ anchor, nodes }) => nodes.map(({ node, option }, index) => ({
    node, option, anchor, shared: nodes.length > 1,
    x: anchor.x, y: anchor.y + (index - (nodes.length - 1) / 2) * 18,
  })));
}

export function optionPointCost(choice: Pick<PendingChoiceView, 'kind'>, option: PendingChoiceOptionView): number | undefined {
  if (option.pointCost !== undefined) return option.pointCost;
  if (choice.kind === 'leaf-race-car' && (option.id === 'yes' || option.id === 'use')) return 1;
  if (choice.kind === 'thirds-pay' && option.id === 'use') return 1;
  return choiceLabelPointCost(option.label);
}

export function optionMoveDelta(choice: Pick<PendingChoiceView, 'kind'>, option: PendingChoiceOptionView): number | undefined {
  if (option.moveDelta !== undefined) return option.moveDelta;
  if (choice.kind === 'leaf-race-car' && (option.id === 'yes' || option.id === 'use')) return 3;
  return choiceLabelMoveDelta(option.label);
}

export function requiresChoiceConfirmation(choice: PendingChoiceView, option: PendingChoiceOptionView, racers: readonly Racer[], track: TrackId) {
  if (option.isPass || PASS_OPTION_IDS.has(option.id) || option.id === 'no' || choice.kind === 'track-branch'
    || option.id === 'roll' || /roll/.test(choice.kind)) return false;
  return (optionPointCost(choice, option) ?? 0) > 0
    || ['leaf-film-card', 'twist-swap', 'flip-flop', 'thirds-swap-first', 'thirds-swap-second'].includes(choice.kind)
    || (choice.kind === 'em-fox' && option.id === 'block')
    || extractOptionRacerId(option, racers) !== undefined
    || extractOptionNode(option, choice, track) !== undefined;
}

const characterName = (id: string | undefined, fallback: string) => CHARACTERS.find(card => card.id === id)?.nameZh ?? fallback;
const targetVerbs: Record<string, string> = {
  hypnotist: '确认召唤', duelist: '确认决斗', mastermind: '确认预测', 'thirds-scooch': '确认绊倒', copycat: '确认复制',
};

export function choiceConfirmText(room: RoomView, choice: PendingChoiceView, option: PendingChoiceOptionView) {
  const actor = room.racers.find(value => value.id === choice.racerId);
  const target = room.racers.find(value => value.id === extractOptionRacerId(option, room.racers));
  const owner = room.players.find(player => player.id === target?.playerId);
  const seat = owner ? `${owner.seat + 1}号` : '';
  const targetCardName = characterName(target?.characterId, target?.characterId ?? option.label);
  if (target && choice.kind === 'flip-flop') return `确认换位 · ${actor ? `${actor.position}格 ↔ ` : ''}${seat}${target.position}格`;
  if (target && (choice.kind === 'thirds-swap-first' || choice.kind === 'thirds-swap-second')) return `确认选${seat}换位 · ${target.position}格`;
  if (target && choice.kind === 'twist-swap') return `确认替换 · ${seat}${targetCardName}`;
  if (choice.kind === 'leaf-film-card') return `确认弃牌复制 · ${characterName(option.characterId ?? option.id, option.label)}`;
  const cost = optionPointCost(choice, option) ?? 0;
  const move = optionMoveDelta(choice, option);
  if (choice.kind === 'leaf-race-car' && cost > 0 && move !== undefined) return `确认付${cost}分 · 主移动+${move}格`;
  if (choice.kind === 'em-bet-amount') return `确认下注${cost}分`;
  if (cost > 0) return `确认付${cost}分 · ${move !== undefined ? `移动${move}格` : option.label}`;
  if (choice.kind === 'em-fox' && option.id === 'block') return '确认消耗1次 · 阻止技能';
  if (target) return `${Object.hasOwn(targetVerbs, choice.kind) ? targetVerbs[choice.kind] : '确认选择'} · ${seat}${targetCardName}(${target.position}格)`;
  const node = extractOptionNode(option, choice, room.track);
  if (node !== undefined) return `确认选第${node}格${option.remainingSteps !== undefined ? ` · 剩${option.remainingSteps}步` : ''}`;
  return `确认 · ${option.label}`;
}
