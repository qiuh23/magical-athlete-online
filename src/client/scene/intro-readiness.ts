export function shouldAutoCompleteIntroOnSceneFailure({ beatKind, sceneFailed, lost, paused }: {
  beatKind?: string;
  sceneFailed: boolean;
  lost: boolean;
  paused: boolean;
}): boolean {
  return beatKind === 'intro' && (sceneFailed || lost) && !paused;
}
