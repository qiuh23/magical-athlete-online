import { CHARACTERS } from '../../shared/characters.js';
import { choiceLabelMoveDelta, choiceLabelPointCost, nodeFromOption, PASS_OPTION_IDS, racerFromOptionId, validChoiceNode } from '../../shared/choice-preview.js';
import type { TrackId } from '../../shared/tracks.js';
import type { PendingChoiceOptionView, PendingChoiceView, Racer, RoomView } from '../../shared/types.js';

export function extractOptionRacerId(option: PendingChoiceOptionView, racers: readonly Racer[]) {
  const projected = option.targetRacerId ?? option.racerId;
  return (projected ? racerFromOptionId(projected, racers)?.id : undefined) ?? racerFromOptionId(option.id, racers)?.id;
}

export function extractOptionNode(option: PendingChoiceOptionView, choice: Pick<PendingChoiceView, 'kind'>, track: TrackId) {
  return validChoiceNode(option.targetNode, track) ?? nodeFromOption(option, choice.kind, track);
}

export type CommitMode = 'instant' | 'preview-confirm';
export type DecisionOptionCategory = 'route' | 'target-racer' | 'target-node' | 'cost' | 'swap' | 'discard' | 'roll' | 'pass' | 'choice';

export interface DecisionOptionContract {
  option: PendingChoiceOptionView;
  id: string;
  commitMode: CommitMode;
  category: DecisionOptionCategory;
  isPass: boolean;
  targetRacerId?: string;
  targetNode?: number;
  costPoints?: number;
  moveDelta?: number;
  remainingSteps?: number;
  consequenceSummary: string;
  confirmText?: string;
  actionable: boolean;
}

export interface DecisionContract {
  choice: PendingChoiceView;
  choiceId: string;
  kind: string;
  actorRacerId?: string;
  title: string;
  isRouteBranch: boolean;
  isDuelRoll: boolean;
  canCollapse: boolean;
  commitModeSummary: 'instant-route' | 'mixed-confirm' | 'instant';
  commitModeBadge: string;
  options: DecisionOptionContract[];
  optionById: ReadonlyMap<string, DecisionOptionContract>;
  boardHighlightRacerIds: ReadonlySet<string>;
  boardHighlightNodes: ReadonlySet<number>;
  hasBoardTargets: boolean;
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

const characterName = (id: string | undefined, fallback: string) => CHARACTERS.find(card => card.id === id)?.nameZh ?? fallback;
const targetVerbs: Record<string, string> = {
  hypnotist: '确认召唤', duelist: '确认决斗', mastermind: '确认预测', 'thirds-scooch': '确认绊倒', copycat: '确认复制',
};

export function choiceConfirmText(room: RoomView, choice: PendingChoiceView, option: PendingChoiceOptionView, racers: readonly Racer[] = room.racers) {
  const actor = racers.find(value => value.id === choice.racerId);
  const targetId = extractOptionRacerId(option, racers);
  const target = racers.find(value => value.id === targetId);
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

const swapKinds = new Set(['twist-swap', 'flip-flop', 'thirds-swap-first', 'thirds-swap-second']);

function describeOption(choice: PendingChoiceView, option: PendingChoiceOptionView, racers: readonly Racer[], track: TrackId) {
  const isPass = !!option.isPass || PASS_OPTION_IDS.has(option.id) || option.id === 'no';
  const targetRacerId = extractOptionRacerId(option, racers);
  const targetNode = extractOptionNode(option, choice, track);
  const costPoints = optionPointCost(choice, option);
  const moveDelta = optionMoveDelta(choice, option);
  const details = { option, id: option.id, isPass, targetRacerId, targetNode, costPoints, moveDelta, remainingSteps: option.remainingSteps };
  const classify = (category: DecisionOptionCategory, commitMode: CommitMode) => ({ ...details, category, commitMode });

  // Route arrows deliberately commit on a single tap (即点即走), even with a target node.
  if (choice.kind === 'track-branch') return classify('route', 'instant');
  if (isPass) return classify('pass', 'instant');
  if (option.id === 'roll' || /roll/.test(choice.kind)) return classify('roll', 'instant');
  if (choice.kind === 'leaf-film-card') return classify('discard', 'preview-confirm');
  if (swapKinds.has(choice.kind)) return classify('swap', 'preview-confirm');
  if ((costPoints ?? 0) > 0 || (choice.kind === 'em-fox' && option.id === 'block')) return classify('cost', 'preview-confirm');
  if (targetRacerId !== undefined) return classify('target-racer', 'preview-confirm');
  if (targetNode !== undefined) return classify('target-node', 'preview-confirm');
  return classify('choice', 'instant');
}

export function classifyOptionCommitMode(choice: PendingChoiceView, option: PendingChoiceOptionView, racers: readonly Racer[], track: TrackId): CommitMode {
  return describeOption(choice, option, racers, track).commitMode;
}

function consequence(details: ReturnType<typeof describeOption>, confirmText?: string): string {
  const { category, option, remainingSteps, targetNode, moveDelta } = details;
  if (category === 'route' && targetNode !== undefined) {
    return `去第${targetNode}格${remainingSteps === undefined ? '' : ` · 剩${remainingSteps}步`}`;
  }
  if (confirmText) return confirmText.replace(/^确认(?: · )?/, '');
  // Expand bare numbers, keeping labels that describe additional effects intact.
  if (category === 'choice' && moveDelta !== undefined && /^[-+]?\d+$/.test(option.label)) {
    return moveDelta === 0 ? '原地不动' : `${moveDelta > 0 ? '前进' : '后退'}${Math.abs(moveDelta)}格`;
  }
  return option.label;
}

/** Only the deciding player receives the private contract. Blocked choices remain inspectable. */
export function buildDecisionContract(room: RoomView, showingRacers: readonly Racer[], actionable: boolean): DecisionContract | null {
  const choice = room.pending;
  if (!choice || choice.playerId !== room.selfId || room.role === 'spectator') return null;
  const canSubmit = actionable && !room.pause && room.closedAt === undefined && room.continuation?.stage !== 'voting';
  const boardHighlightRacerIds = new Set<string>();
  const boardHighlightNodes = new Set<number>();
  const options = choice.options.map(option => {
    const details = describeOption(choice, option, showingRacers, room.track);
    if (!details.isPass) {
      if (details.targetRacerId !== undefined) boardHighlightRacerIds.add(details.targetRacerId);
      if (details.targetNode !== undefined) boardHighlightNodes.add(details.targetNode);
    }
    const confirmText = details.commitMode === 'preview-confirm' ? choiceConfirmText(room, choice, option, showingRacers) : undefined;
    return { ...details, confirmText, consequenceSummary: consequence(details, confirmText), actionable: canSubmit };
  });
  const isRouteBranch = choice.kind === 'track-branch';
  const hasConfirmation = options.some(option => option.commitMode === 'preview-confirm');
  return {
    choice, choiceId: choice.id, kind: choice.kind, actorRacerId: choice.racerId, title: choice.title,
    isRouteBranch, isDuelRoll: /duel-roll|cletus.*roll/.test(choice.kind), canCollapse: true,
    commitModeSummary: isRouteBranch ? 'instant-route' : hasConfirmation ? 'mixed-confirm' : 'instant',
    commitModeBadge: isRouteBranch ? '即点即走' : hasConfirmation ? '预选后确认' : '',
    options, optionById: new Map(options.map(option => [option.id, option])),
    boardHighlightRacerIds, boardHighlightNodes,
    hasBoardTargets: boardHighlightRacerIds.size > 0 || boardHighlightNodes.size > 0,
  };
}
