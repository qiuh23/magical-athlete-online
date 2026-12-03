const OCCLUDING_ELEMENTS = [
  '.race-hud-shell > *', '.board-minimap', '.portal-pair-panel', '.floating-racers.is-popover',
  '.race-choice-dock', '.race-intro', '.dice-spotlight', '.pawn-seat', '.score-float', '.race-moment', '.ability-reveal-card',
].join(', ');

/** Find the visible UI bounds in board coordinates for projected tile labels. */
export function sceneLabelObstacles(board: HTMLElement) {
  const stage = board.closest('.immersive-race') ?? board;
  const origin = board.getBoundingClientRect();
  return [...stage.querySelectorAll<HTMLElement>(OCCLUDING_ELEMENTS)].flatMap(element => {
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height || getComputedStyle(element).visibility === 'hidden') return [];
    return [{
      left: rect.left - origin.left,
      right: rect.right - origin.left,
      top: rect.top - origin.top,
      bottom: rect.bottom - origin.top,
    }];
  });
}
