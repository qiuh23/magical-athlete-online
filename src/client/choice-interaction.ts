import type { TrackId } from '../shared/tracks.js';
import type { PendingChoiceOptionView, PendingChoiceView, Racer, RoomView } from '../shared/types.js';
import { classifyOptionCommitMode, extractOptionNode, extractOptionRacerId } from './ui/decision-contract.js';

export { choiceConfirmText, extractOptionNode, extractOptionRacerId, optionMoveDelta, optionPointCost } from './ui/decision-contract.js';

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

export function requiresChoiceConfirmation(choice: PendingChoiceView, option: PendingChoiceOptionView, racers: readonly Racer[], track: TrackId) {
  return classifyOptionCommitMode(choice, option, racers, track) === 'preview-confirm';
}
