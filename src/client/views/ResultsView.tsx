import { useEffect, useState, type ReactNode } from 'react';
import { matchRaceCount } from '../../shared/competition.js';
import type { RoomConfig } from '../../shared/room-config.js';
import type { GameAction, RoomView } from '../../shared/types.js';
import { Avatar } from '../avatars.js';
import type { EventLogFocusFilter, ScoreCategory } from '../EventLog.js';
import { Icon } from '../Icons.js';
import { Modal } from '../Modal.js';
import { RoomConfigPanel, type RoomConfigDraftState } from '../RoomConfig.js';
import { rankPlayersByScore } from '../standings.js';
import { Button, characterName, type ShowCharacter } from './RoomSubpanels.js';

export type SaveAndRematchResult = { ok: true } | { ok: false; stage: 'configure' | 'sync' | 'rematch'; error: string };
type RematchTx = { state: 'idle' | 'saving' | 'saved-rematch-failed'; error?: string };

const formatSignedPoints = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)}`;
const CATEGORY_LABELS: Record<ScoreCategory, string> = { placement: '名次', map: '地图', skill: '技能', event: '赛事' };

export function ResultsView({ room, busy, closeDisabled, onEnd, act, onSaveAndRematch, onDetail, onInspectScore, continuationNotice, feedback }: {
  room: RoomView;
  busy: boolean;
  closeDisabled: boolean;
  onEnd: () => void;
  act: (action: GameAction) => Promise<boolean>;
  onSaveAndRematch: (config: RoomConfig) => Promise<SaveAndRematchResult>;
  onDetail: ShowCharacter;
  onInspectScore?: (filter: EventLogFocusFilter) => void;
  continuationNotice?: ReactNode;
  feedback?: ReactNode;
}) {
  const finished = room.phase === 'finished';
  const result = room.results.at(-1);
  const ranked = rankPlayersByScore(room.players);
  const winners = ranked.filter(entry => entry.isLeader);
  const placements = [...(result?.placements ?? [])].sort((a, b) => a.rank - b.rank);
  const [configDraft, setConfigDraft] = useState<RoomConfigDraftState | null>(null);
  const [rematchConfirmOpen, setRematchConfirmOpen] = useState(false);
  const [rematchTx, setRematchTx] = useState<RematchTx>({ state: 'idle' });
  const [retrying, setRetrying] = useState(false);
  const submitting = rematchTx.state === 'saving' || retrying;
  const closeRematch = () => {
    setRematchConfirmOpen(false);
    setRematchTx({ state: 'idle' });
  };
  useEffect(closeRematch, [room.code, room.round, finished, room.hostId]);
  const saveAndRematch = async () => {
    if (!configDraft?.valid || !configDraft.dirty || busy || submitting || rematchTx.state !== 'idle') return;
    setRematchTx({ state: 'saving' });
    const result = await onSaveAndRematch(configDraft.config);
    if (result.ok) closeRematch();
    else setRematchTx({ state: result.stage === 'configure' ? 'idle' : 'saved-rematch-failed', error: result.error });
  };
  const rematchOnly = async () => {
    if (busy || submitting) return;
    setRetrying(true);
    try {
      if (await act({ type: 'rematch' })) closeRematch();
      else setRematchTx(previous => ({ ...previous, error: '重新开局未确认，请同步后重试。' }));
    } finally {
      setRetrying(false);
    }
  };
  const scoreByPlayer = new Map((result?.scores ?? []).map(entry => [entry.playerId, entry]));
  const placedPlayers = new Set(placements.map(place => place.playerId));
  const resultTotals = (playerId: string) => {
    const total = scoreByPlayer.get(playerId)?.total ?? placements.reduce((sum, place) => sum + (place.playerId === playerId ? place.points : 0), 0);
    const owner = room.players.find(player => player.id === playerId);
    return <div className="result-row-totals">
      <strong>本场 {formatSignedPoints(total)}分</strong>
      {owner && <span>总分 {owner.score}分</span>}
    </div>;
  };
  const inspect = (round: number, playerId: string, category: ScoreCategory) => {
    if (!onInspectScore) return;
    const owner = room.players.find(p => p.id === playerId);
    const playerName = owner?.name ?? '选手';
    onInspectScore({ round, playerId, playerName, category, label: `第 ${round} 场 · ${playerName} · ${CATEGORY_LABELS[category]}分` });
  };
  const renderBreakdownRow = (playerId: string, round: number) => {
    const owner = room.players.find(p => p.id === playerId);
    const entry = scoreByPlayer.get(playerId);
    if (!owner || !entry) return null;
    const before = owner.score - entry.total;
    const chips: { category: ScoreCategory; value: number }[] = [
      { category: 'placement', value: entry.placement },
      { category: 'map', value: entry.map },
      { category: 'skill', value: entry.skill },
      { category: 'event', value: entry.event },
    ];
    return <div className="result-score-breakdown" data-testid={`result-breakdown-${playerId}`}>
      <div className="result-breakdown-chips">
        <strong>{owner.name}</strong>
        {chips.map(({ category, value }) => <button key={category} type="button" className={`score-chip${value < 0 ? ' is-negative' : value > 0 ? ' is-positive' : ''}`} onClick={() => inspect(round, playerId, category)} title={`查看第 ${round} 场${CATEGORY_LABELS[category]}得分记录`}>
          <span>{CATEGORY_LABELS[category]}</span><b>{formatSignedPoints(value)}</b>
        </button>)}
      </div>
      <div className="result-breakdown-totals">
        <span className={`round-net${entry.total < 0 ? ' is-negative' : ''}`}>本场 {formatSignedPoints(entry.total)}分</span>
        <span className="cumulative-delta">总分 {before} → <b>{owner.score}</b></span>
      </div>
    </div>;
  };
  const handlePrimaryAction = () => {
    if (!finished) { void act({ type: 'next' }); return; }
    if (configDraft?.dirty) { setRematchConfirmOpen(true); return; }
    void act({ type: 'rematch' });
  };
  return <section className="results-panel">
    <div className="results-title"><Icon kind="trophy" size={30} /><div><h2>{finished ? `${winners.map(({ player }) => player.name).join('、')}夺冠！` : `第 ${room.round} 场，收工！`}</h2>{finished && !room.continuation && <p>{matchRaceCount(room)} 场 · 总成绩</p>}</div></div>
    {result?.drawReason==='forced-cycle'&&<p className="round-draw-notice" role="status" title="本场强制循环，按项目房规和局收尾：保留已取得名次和积分，未完赛选手不追加名次分。本局按已确认积分继续结算。">强制和局：已确认名次和积分保留，未完赛不追加名次分。</p>}
    {finished ? <div className="final-ranking">{ranked.map(({ player, rank, isLeader }) => <div key={player.id} className={`rank-${rank} ${isLeader ? 'winner' : ''}`} data-rank={rank}><span className="ranking-number">{isLeader ? '★' : rank}</span><i style={{ background: player.color }} /><strong>{player.name}{player.id === room.selfId && <small>你</small>}{player.isAI && <small>电脑</small>}{!!player.nicknameBadge && <small>#{player.nicknameBadge}</small>}</strong><span className="ranking-score">{player.score}<small>分</small></span></div>)}</div> : <div className="round-results is-by-rank" aria-label="本场名次">{placements.map(place => {
      const owner = room.players.find(player => player.id === place.playerId);
      return <div className={`result-racer rank-${place.rank}`} key={place.racerId}>
        <span className="rank-medal">{place.rank}</span>
        <button type="button" aria-label={`查看${characterName(place.characterId)}详情`} onClick={() => onDetail(place.characterId, place.racerId)}><Avatar id={place.characterId} /></button>
        <div className="result-racer-name"><h3>{characterName(place.characterId)}</h3><p>{owner?.name}</p></div>
        {resultTotals(place.playerId)}
      </div>;
    })}{result && room.players.filter(player => !placedPlayers.has(player.id)).map(player => <div className="result-team-header result-unplaced" key={player.id}>
      <i style={{ background: player.color }} /><strong>{player.name}</strong><span>未完赛</span>{resultTotals(player.id)}
    </div>)}</div>}
    <details className="score-audit" name="result-details"><summary>查看明细</summary><div className="results-detail-body">{!finished && result?.scores?.map(entry => <div key={entry.playerId}>{renderBreakdownRow(entry.playerId, result.round)}</div>)}{room.results.map(r=><div key={r.round}><h3>第 {r.round} 场</h3>{r.scores?<table><thead><tr><th>玩家</th><th>名次</th><th>地图</th><th>技能</th><th>赛事</th><th>合计</th></tr></thead><tbody>{r.scores.map(entry=><tr key={entry.playerId}><th>{room.players.find(p=>p.id===entry.playerId)?.name}</th><td><button type="button" className="audit-score-link" onClick={() => inspect(r.round, entry.playerId, 'placement')}>{entry.placement}</button></td><td><button type="button" className="audit-score-link" onClick={() => inspect(r.round, entry.playerId, 'map')}>{entry.map}</button></td><td><button type="button" className="audit-score-link" onClick={() => inspect(r.round, entry.playerId, 'skill')}>{entry.skill}</button></td><td><button type="button" className="audit-score-link" onClick={() => inspect(r.round, entry.playerId, 'event')}>{entry.event}</button></td><td>{entry.total}</td></tr>)}</tbody></table>:<p>旧存档没有分类积分记录，名次奖励见原结果。</p>}</div>)}</div></details>
    {finished&&!room.continuation&&<RoomConfigPanel room={room} busy={busy} act={act} results onDraftChange={setConfigDraft} />}
    <div className="results-actions">{feedback}{room.continuation ? continuationNotice : room.role !== 'spectator' && room.selfId === room.hostId ? <div className="results-host-actions" data-testid="results-host-actions"><Button disabled={busy} onClick={handlePrimaryAction}>{finished ? '再来一局' : '前往下一场'}</Button><Button className="button-danger" disabled={closeDisabled} onClick={onEnd}>解散房间<Icon kind="flag" /></Button></div> : <p>等待房主{finished ? '选择「再来一局」' : '前往下一场'}。{room.role !== 'spectator' && '你的位置会保留。'}</p>}</div>
    {/* A configure snapshot clears dirty before rematch resolves. The dialog owns its own lifetime. */}
    {rematchConfirmOpen && finished && !room.continuation && <Modal
      title={rematchTx.state === 'saved-rematch-failed' ? '重新开局未完成' : rematchTx.state === 'saving' ? '正在保存并重开' : '下一局设置尚未保存'}
      busy={submitting} descriptionId="rematch-draft-description" onClose={closeRematch}>
      <div className="end-room-confirm">
        {rematchTx.state === 'saved-rematch-failed' ? <>
          <p id="rematch-draft-description" className="end-room-error" data-testid="rematch-partial-failure" role="alert">
            新设置已保存，但重新开局未完成：{rematchTx.error}
          </p>
          <div className="end-room-confirm-actions">
            <Button secondary data-modal-focus="" disabled={submitting} onClick={closeRematch}>关闭</Button>
            <Button disabled={busy || submitting} onClick={rematchOnly}>重试重新开局</Button>
          </div>
        </> : <>
          <p id="rematch-draft-description" role="status">{rematchTx.state === 'saving' ? '正在保存新设置并重新开局…' :
            '你修改了「下一局设置」但尚未保存。请选择以新设置重开，或沿用已保存设置直接开局。'}</p>
          {configDraft && !configDraft.valid && <p className="end-room-error" role="alert">当前草稿存在配置问题：{configDraft.error}</p>}
          {rematchTx.error && <p className="end-room-error" role="alert">{rematchTx.error}</p>}
          <div className="end-room-confirm-actions">
            <Button secondary data-modal-focus="" disabled={submitting} onClick={closeRematch}>取消</Button>
            <Button secondary disabled={busy || submitting} onClick={rematchOnly}>沿用已保存设置重开</Button>
            <Button disabled={busy || submitting || !configDraft?.valid || !configDraft.dirty} onClick={saveAndRematch}>保存新设置并重开</Button>
          </div>
        </>}
      </div>
    </Modal>}
  </section>;
}
