import { useState } from 'react';
import { CHARACTERS, type CharacterData } from '../shared/characters.js';
import type { CharacterPool } from '../shared/types.js';

export const POOL_LABELS: Record<CharacterPool, string> = {original: '原作', 'second-wind': 'Second Wind', mixed: '两代混合', wurstii:'原作＋Wurstii A', all:'原作＋Second Wind＋Wurstii A'};
export const EDITION_LABELS = { original:'基础角色包', 'second-wind':'Second Wind', 'extra-mile':'Extra Mile', leaf:'Leaf’s Fan Expansion', wurstii:'Wurstii A' } as const;
export type TimingBucket = 'dice' | 'move' | 'pass' | 'trip' | 'stop' | 'turn' | 'pre' | 'score' | 'continuous';
export const TIMING_FILTER_LABELS: Record<TimingBucket, string> = {
  dice: '掷骰时',
  move: '移动时',
  pass: '越过时',
  trip: '绊倒时',
  stop: '停格/同格',
  turn: '回合时',
  pre: '赛前/选秀',
  score: '得分/冲线',
  continuous: '持续/反应',
};

function timingTokenToBucket(token: string): TimingBucket {
  if (token === 'before-race' || token === 'draft') return 'pre';
  if (token === 'pass' || token === 'passed') return 'pass';
  if (token === 'trip' || token === 'trip-immunity' || token === 'recovery' || token === 'recover') return 'trip';
  if (token === 'stop' || token === 'before-stop' || token === 'main-stop' || token === 'shared-space') return 'stop';
  if (token.includes('roll') || token.includes('die') || token === 'reroll-window' || token === 'push-your-luck') return 'dice';
  if (token.includes('move') || token.includes('main') || token === 'warp' || token === 'leader-change') return 'move';
  if (token.includes('turn')) return 'turn';
  if (token === 'score' || token === 'first-finish' || token === 'before-first-finish' || token === 'race-end') return 'score';
  return 'continuous';
}

export function characterTimingTags(character?: CharacterData): { bucket: TimingBucket; label: string }[] {
  const seen = new Set<TimingBucket>();
  const tags: { bucket: TimingBucket; label: string }[] = [];
  for (const token of character?.timing ?? []) {
    const bucket = timingTokenToBucket(token);
    if (!seen.has(bucket)) {
      seen.add(bucket);
      tags.push({ bucket, label: TIMING_FILTER_LABELS[bucket] });
    }
  }
  return tags.length ? tags : [{ bucket: 'continuous', label: '常规' }];
}

export const isSecondWind = (character?: CharacterData) => character?.edition === 'second-wind';
export function EditionBadge({ character, compact = false }: {character?: CharacterData; compact?: boolean}) { const edition=character?.edition??'original'; return <span className={`edition-badge ${edition}`}>{EDITION_LABELS[edition]}{!compact && ['extra-mile','leaf','wurstii'].includes(edition)&&' · 非官方粉丝扩展'}</span>; }

export function useCharacterFilter({ collapsible = false, totalCount = 0 }: { collapsible?: boolean; totalCount?: number } = {}) {
  const [edition, setEdition] = useState<keyof typeof EDITION_LABELS | 'all'>('all');
  const [timing, setTiming] = useState<TimingBucket | 'all'>('all');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const search = query.trim().toLocaleLowerCase();
  const active = edition !== 'all' || timing !== 'all' || !!search;
  const filter = (ids: readonly string[]) => ids.filter(id => {
    const character = CHARACTERS.find(card => card.id === id);
    if (!character) return false;
    if (edition !== 'all' && (character.edition ?? 'original') !== edition) return false;
    if (timing !== 'all' && !characterTimingTags(character).some(tag => tag.bucket === timing)) return false;
    if (!search) return true;
    const tagText = characterTimingTags(character).map(tag => tag.label).join(' ');
    return `${character.nameZh} ${character.nameEn} ${id} ${tagText}`.toLocaleLowerCase().includes(search);
  });
  const reset = () => { setEdition('all'); setTiming('all'); setQuery(''); };
  const resetButton = active && <button type="button" className="text-button filter-reset-button" onClick={reset}>重置筛选</button>;
  const toggle = (visibleCount: number) => <button type="button" className="character-filter-toggle" aria-label="筛选" aria-expanded={open}
    title={active ? `显示 ${visibleCount} / ${totalCount} 位` : '筛选'} onClick={() => setOpen(previous => !previous)}>
    {active ? '筛选 ✓' : '筛选'}
  </button>;
  const controls = (!collapsible || open) && <div className="character-filters">
      <input aria-label="搜索角色" type="search" placeholder="搜索名称 / English / 触发时机" value={query} onChange={event => setQuery(event.target.value)} />
      <label>版本筛选<select aria-label="角色版本筛选" value={edition} onChange={event => setEdition(event.target.value as typeof edition)}><option value="all">全部角色包</option>{Object.entries(EDITION_LABELS).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>触发时机<select aria-label="触发时机筛选" value={timing} onChange={event => setTiming(event.target.value as typeof timing)}><option value="all">全部时机</option>{Object.entries(TIMING_FILTER_LABELS).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {resetButton}
  </div>;
  return { filter, toggle, controls };
}
