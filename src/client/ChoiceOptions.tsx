import { CHARACTERS } from '../shared/characters.js';
import type { GameAction, RoomView } from '../shared/types.js';
import { Avatar } from './avatars.js';
import { Icon } from './Icons.js';
import { ChoiceAbilityHint } from './ChoiceAbilityHint.js';
import { choiceVisual, scrollSelectedOption } from './choice-visuals.js';
import { choiceAction } from './choice-dock.js';
import { buildDecisionContract, type DecisionContract } from './ui/decision-contract.js';
import { currentController } from './character-context.js';

/** One horizontal row, not a page of cards. Choosing and inspecting are separate
 * 44px controls; the full authority-provided label remains the accessible name. */
export function ChoiceOptions({ decisionContract, onCollapsedChange, room, busy, duel, act,
  onDetail, onExplain, selectedOptionId, onPreselect }: {
  decisionContract?: DecisionContract;
  onCollapsedChange?: (collapsed: boolean) => void;
  room: RoomView;
  busy: boolean;
  duel: boolean;
  act: (action: GameAction) => void;
  onDetail: (id: string, racerId?: string) => void;
  onExplain: (label: string, number: string) => void;
  selectedOptionId?: string;
  onPreselect?: (id: string) => void;
}) {
  const choice = room.pending;
  if (!choice) return null;
  const contract = decisionContract ?? buildDecisionContract(room, room.racers, !busy);
  if (contract && contract.choiceId !== choice.id) return null;
  return <div className="choice-options choice-dock-options" role="group" aria-label="选择选项，横向滑动查看更多">{choice.options.map(option => {
    const optContract = contract?.optionById.get(option.id);
    const racer = room.racers.find(value => value.id === optContract?.targetRacerId);
    const card = CHARACTERS.find(card => card.id === (option.characterId ?? racer?.characterId ?? option.id));
    const owner = racer ? currentController(room, racer) : undefined;
    const visual = card ? undefined : choiceVisual(option);
    const selected = selectedOptionId === option.id;
    const secondary = optContract?.isPass;
    const number = visual ? option.targetNode ?? visual.number : undefined;
    const unit = option.targetNode !== undefined || /^(?:进入)?第\s*\d+\s*格/.test(option.label) ? '格' : /^下注/.test(option.label) ? '分' : undefined;
    const cost = optContract?.costPoints ?? (visual?.cost !== undefined ? Number(visual.cost) : undefined);
    const delta = optContract?.moveDelta;
    const remaining = option.remainingSteps ?? visual?.remainingSteps;
    // Legacy standalone callers supply only act. A managed preview must have a selection handler.
    const canPreview = !decisionContract || optContract?.commitMode !== 'preview-confirm' || !!onPreselect;
    const allowed = canPreview && !!optContract?.actionable && !!choiceAction(room, busy, option.id);
    return <div ref={selected ? scrollSelectedOption : undefined} className={`choice-dock-option ${card ? 'is-character' : visual ? 'is-number' : 'is-text'}${selected ? ' is-selected' : ''}`} key={option.id} data-choice-character={card?.id}>
      <button type="button" className={`button choice-dock-action ${secondary ? 'is-secondary' : ''}`} data-choice-target={option.id} data-commit-mode={optContract?.commitMode} aria-pressed={selected} aria-label={option.label} title={option.label} disabled={!allowed} onClick={() => {
        const action = choiceAction(room, busy, option.id);
        if (!allowed || !action || !optContract) return;
        if (optContract.commitMode === 'preview-confirm' && onPreselect) {
          onCollapsedChange?.(false);
          onPreselect(option.id);
        } else act(action);
      }}>
        {card && <Avatar id={card.id} />}{duel && <Icon kind="dice" size={22} />}
        <span className="choice-dock-label"><strong>{number !== undefined ? <>{number}{unit && <small>{unit}</small>}</> : option.label}</strong>
          {racer && <small>{owner ? `${owner.seat + 1}号 · ` : ''}{racer.position}格{racer.tripped ? ' · 绊倒' : ''}</small>}
          {((cost ?? 0) > 0 || delta !== undefined || remaining !== undefined || visual?.count || visual?.retreat !== undefined || (option.targetNode !== undefined && number === undefined)) && <span className="choice-dock-metrics">
            {visual?.count && <small>×{visual.count}</small>}
            {cost !== undefined && cost > 0 && (choice.kind === 'em-bet-amount'
              ? <small>下注{cost}分</small>
              : <small aria-label={`支付${cost}分`}>−{cost}分</small>)}
            {delta !== undefined && <small>{delta < 0 ? '−' : delta > 0 ? '+' : ''}{Math.abs(delta)}格</small>}
            {visual?.retreat !== undefined && <small>目标 −{visual.retreat}</small>}
            {option.targetNode !== undefined && number === undefined && <small>第{option.targetNode}格</small>}
            {remaining !== undefined && <small>剩 {remaining} 步</small>}
          </span>}
        </span>
      </button>
      {card ? <button type="button" className="choice-dock-inspect" data-choice-inspect={option.id} aria-label={`查看${card.nameZh}详情`} title={`${card.nameZh} · 能力详情`} onClick={event => { event.currentTarget.focus({ preventScroll: true }); onDetail(card.id, racer?.id); }}><Icon kind="info" size={18} /></button> : <button type="button" className="choice-dock-inspect" data-choice-inspect={option.id} aria-label={`查看选项${visual?.number ?? option.label}详情`} title="选项详情" onClick={event => { event.currentTarget.focus({ preventScroll: true }); onExplain(option.label, visual?.number ?? ''); }}><Icon kind="info" size={18} /></button>}
      {card && <ChoiceAbilityHint characterId={card.id} racer={racer} />}
    </div>;
  })}</div>;
}
