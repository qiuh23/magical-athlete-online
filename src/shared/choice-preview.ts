import { CHARACTERS } from './characters.js';
import { TRACKS, type TrackId } from './tracks.js';
import type { ChoiceDiceHint, ChoiceOption, GameEvent, GameState, PendingChoice, PendingChoiceView, Racer, Task } from './types.js';

const characterIds = new Set(CHARACTERS.map(card => card.id));
const knownCard = (id: unknown): id is string => typeof id === 'string' && characterIds.has(id);
const NODE_CHOICES = new Set(['track-branch', 'track-place', 'third-wheel', 'em-mark', 'thirds-trampoline', 'em-whisper']);
export const PASS_OPTION_IDS: ReadonlySet<string> = new Set(['skip', 'pass', 'decline', 'keep', 'allow']);
const numberOption = (id: string) => id.trim() !== '' && Number.isFinite(Number(id)) ? Number(id) : undefined;

export function racerFromOptionId(id: string, racers: readonly Racer[]) {
  const colon = id.indexOf(':');
  return (colon > 0 ? racers.find(racer => racer.id === id.slice(colon + 1)) : undefined)
    ?? racers.find(racer => racer.id === id);
}

export function validChoiceNode(value: unknown, track: TrackId): number | undefined {
  const definition = TRACKS[track];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return;
  if (definition.nodes ? Object.hasOwn(definition.nodes, value) : value <= definition.finish) return value;
}

export function nodeFromOption(option: ChoiceOption, kind: string, track: TrackId) {
  if (!NODE_CHOICES.has(kind)) return;
  const labelNode = /^第\s*(\d+)\s*格$|^进入第\s*(\d+)\s*格/.exec(option.label);
  return validChoiceNode(numberOption(option.id), track)
    ?? validChoiceNode(Number(labelNode?.[1] ?? labelNode?.[2]), track);
}

export function choiceLabelPointCost(label: string) {
  const match = /^(?:支付|花|下注)([1-9]\d*)分/.exec(label);
  return match ? Number(match[1]) : undefined;
}

export function choiceLabelMoveDelta(label: string) {
  const retreat = /向后传送(\d+)格/.exec(label);
  if (retreat) return -Number(retreat[1]);
  const advance = /移动(\d+)格|自己前进(\d+)|向前传送(\d+)格/.exec(label);
  if (advance) return Number(advance[1] ?? advance[2] ?? advance[3]);
}

function pointCost(kind: string, option: ChoiceOption, isPass: boolean) {
  const { id, label } = option;
  if ((kind === 'em-moneybags' && !isPass) || (kind === 'thirds-pay' && id === 'use')
    || (kind === 'leaf-race-car' && (id === 'yes' || id === 'use'))) return 1;
  if (kind === 'em-bet-amount' && Number.isInteger(Number(id)) && Number(id) > 0) return Number(id);
  return choiceLabelPointCost(label);
}

function moveDelta(choice: PendingChoice, option: ChoiceOption, isPass: boolean) {
  const { id, label } = option;
  if ((choice.kind === 'em-moneybags' && !isPass) || choice.kind === 'em-witch-self' || choice.kind === 'thirds-secret') {
    const distance = numberOption(id);
    if (distance !== undefined) return distance;
  }
  if (choice.kind === 'em-scout') {
    if (id === 'forward') return 1;
    if (id === 'back') return -1;
  }
  // The engine uses "use" for the same affirmative option in existing games.
  if (id === 'yes' || id === 'use') {
    if (choice.kind === 'leaf-race-car') return 3;
    if (choice.kind === 'legs') return 5;
    if (choice.kind === 'mole') return 6;
    if (choice.kind === 'alchemist') return 4;
    if (choice.kind === 'em-echo' && typeof choice.context.distance === 'number' && Number.isFinite(choice.context.distance)) return choice.context.distance;
  }
  return choiceLabelMoveDelta(label);
}

const dieFace = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6;
const publicDiceTypes = new Set(['die', 'die-trigger', 'roll', 'ability-dice', 'multi-dice']);

/** Describe this decision's public die, never a prior turn or a hidden contest result. */
function choiceDice(game: GameState, choice: PendingChoice): ChoiceDiceHint | undefined {
  if (['duel-roll', 'em-cletus-roll', 'cheatah-guess', 'thirds-guess'].includes(choice.kind)) return;
  const context = choice.context;
  const hint = (racerId: unknown, faces: unknown, characterId?: string): ChoiceDiceHint | undefined => {
    if (!Array.isArray(faces) || !faces.length || !faces.every(dieFace)) return;
    if (knownCard(characterId)) return { characterId, faces: [...faces] };
    const racer = game.racers.find(racer => racer.id === racerId);
    return racer ? { racerId: racer.id, faces: [...faces] } : undefined;
  };
  const eventHint = (event?: GameEvent) => event && publicDiceTypes.has(event.type) ? hint(event.source, event.faces, event.actor?.characterId) : undefined;
  const taskHint = (task: Task | undefined, publicOnly = false) => {
    if (!task || task.kind !== 'rollBatch' || ['duel', 'em-cletus'].includes(String(task.purpose)) || !dieFace(task.heldFace)) return;
    const event = game.logs.find(event => event.id === task.dieEventId);
    if (publicOnly) return eventHint(event);
    const npc = task.purpose === 'thirds-npc' ? (game.flags.thirds as { npc?: { id: string } } | undefined)?.npc : undefined;
    return hint(task.racerId, [task.heldFace], event?.actor?.characterId ?? npc?.id);
  };
  // A raw-die reaction may interrupt the throw before lastRoll is updated.
  const interruptedDie = () => {
    for (const task of game.queue) { const result = taskHint(task, true); if (result) return result; }
  };
  const currentDie = (racerId?: unknown) => {
    const turn = game.logs.findLastIndex(event => event.type === 'turn');
    if (turn < 0) return;
    for (let index = game.logs.length - 1; index > turn; index--) {
      const event = game.logs[index]!;
      if (racerId !== undefined && event.source !== racerId) continue;
      const result = eventHint(event); if (result) return result;
    }
  };
  if (choice.kind === 'critic') return hint(context.target, [context.face]);
  if (choice.kind === 'nemesis') return hint(context.targetId ?? game.currentRacerId, [context.face]);
  if (choice.kind === 'thirds-pay' || choice.kind === 'em-heads') return taskHint(context.task as Task | undefined);
  if (choice.kind === 'em-fox') {
    const task = context.task as Task | undefined;
    // Before a new throw there is no result to show, even if this turn had other dice.
    if (task?.kind === 'rollDie' || task?.kind === 'rollBatch') return taskHint(task);
    return interruptedDie() ?? currentDie();
  }
  if (dieFace(context.face)) return hint(choice.racerId, [context.face]);
  if (choice.kind === 'leaf-philanthropist-die') return hint(choice.racerId, context.faces);
  if (choice.kind === 'leaf-philanthropist-target' || choice.kind === 'mr-dice-pick' || choice.kind === 'mr-dice-reroll') return currentDie(choice.racerId);
  if (choice.kind === 'suckerfish' || choice.kind === 'thirds-fish' || choice.kind === 'track-branch') {
    const motion = context.motion as Task | undefined;
    return interruptedDie() ?? (motion?.cause === 'main' ? currentDie(context.lead ?? choice.racerId) : undefined);
  }
}

function choiceRacers(game: GameState, choice: PendingChoice, diceHint?: ChoiceDiceHint) {
  const ids = new Set<string>();
  const add = (id: unknown) => { if (typeof id === 'string' && game.racers.some(racer => racer.id === id)) ids.add(id); };
  const references = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    const context = value as Record<string, unknown>;
    for (const key of ['sourceId', 'source', 'targetId', 'target', 'lead', 'duelistId', 'cheatahId', 'racerId', 'first']) add(context[key]);
    if (Array.isArray(context.targets)) context.targets.forEach(add);
    if (Array.isArray(context.plans)) for (const plan of context.plans) if (plan && typeof plan === 'object') add(plan.racerId);
  };
  references(choice.context); references(choice.context.task); references(choice.context.motion);
  add(diceHint?.racerId); add(choice.racerId);
  for (const option of choice.options) add(racerFromOptionId(option.id, game.racers)?.id);
  return [...ids];
}

/** Called inside the existing private pending-choice projection. Never copy context. */
export function projectChoice(game: GameState, choice: PendingChoice): PendingChoiceView {
  const champions = choice.kind === 'twin' ? choice.context.champions as Record<string, { power?: unknown }> | undefined : undefined;
  const swap = choice.kind === 'twist-swap' ? (game.flags.twist as { swap?: { playerId: string; cardId?: string; decided: boolean }[] } | undefined)?.swap : undefined;
  const offered = swap?.find(offer => offer.playerId === choice.playerId && !offer.decided)?.cardId;
  const originRacerId = choice.kind === 'thirds-swap-second' && typeof choice.context.first === 'string'
    && game.racers.some(racer => racer.id === choice.context.first) ? choice.context.first : undefined;
  const diceHint = choiceDice(game, choice);
  const relatedRacerIds = choiceRacers(game, choice, diceHint);
  return {
    id: choice.id, playerId: choice.playerId, racerId: choice.racerId, title: choice.title,
    optional: choice.optional, kind: choice.kind,
    ...(knownCard(offered) ? { offeredCharacterId: offered } : {}),
    ...(originRacerId ? { originRacerId } : {}),
    ...(diceHint ? { diceHint } : {}),
    ...(relatedRacerIds.length ? { relatedRacerIds } : {}),
    options: choice.options.map(option => {
      const racer = racerFromOptionId(option.id, game.racers);
      const power = champions?.[option.id]?.power;
      const characterId = knownCard(power) ? power : racer?.characterId ?? (knownCard(option.id) ? option.id : undefined);
      const isPass = PASS_OPTION_IDS.has(option.id) || (choice.optional && option.id === 'no');
      const targetNode = nodeFromOption(option, choice.kind, game.track)
        ?? (option.id === 'yes' || (option.id === 'use' && ['third-wheel', 'wurstii-pitfall-harry'].includes(choice.kind))
          ? validChoiceNode(choice.context.position, game.track) : undefined);
      const track = TRACKS[game.track];
      const remainingSteps = targetNode !== undefined && (choice.kind === 'track-branch' || choice.kind === 'track-place')
        ? track.remaining?.[targetNode] ?? (game.flags.reversed ? targetNode : Math.max(0, track.finish - targetNode))
        : undefined;
      const cost = pointCost(choice.kind, option, isPass), delta = moveDelta(choice, option, isPass);
      return {
        id: option.id, label: option.label,
        ...(characterId ? { characterId } : {}),
        ...(racer ? { racerId: racer.id, targetRacerId: racer.id } : {}),
        ...(isPass ? { isPass } : {}),
        ...(targetNode !== undefined ? { targetNode } : {}),
        ...(remainingSteps !== undefined ? { remainingSteps } : {}),
        ...(cost !== undefined ? { pointCost: cost } : {}),
        ...(delta !== undefined ? { moveDelta: delta } : {}),
      };
    }),
  };
}
