export interface RankedPlayer<T extends { score: number }> {
  player: T;
  rank: number;
  isLeader: boolean;
  tied: boolean;
}

export function rankPlayersByScore<T extends { score: number }>(players: readonly T[]): RankedPlayer<T>[] {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  let rank = 1;
  return sorted.map((player, index) => {
    const tiedWithPrevious = player.score === sorted[index - 1]?.score;
    if (!tiedWithPrevious) rank = index + 1;
    return { player, rank, isLeader: rank === 1, tied: tiedWithPrevious || player.score === sorted[index + 1]?.score };
  });
}
