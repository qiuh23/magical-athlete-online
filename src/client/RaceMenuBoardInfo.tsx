import type { Racer, RoomView } from '../shared/types.js';
import { CHARACTERS } from '../shared/characters.js';
import { Avatar } from './avatars.js';
import { Icon } from './Icons.js';

const characterName = (id: string) => CHARACTERS.find(card => card.id === id)?.nameZh ?? id;

export function publicDiceBatch(room: RoomView, racers: Racer[]) {
  const boundary = room.logs.findLast(event => event.type === 'turn' || event.type === 'reveal')?.id ?? 0;
  const batch = room.logs.findLast(event => event.type === 'multi-dice' && event.id > boundary);
  if (batch?.faces?.length !== 6) return null;
  const actor = racers.find(racer => racer.id === batch.source);
  return actor ? { actor, faces: batch.faces } : null;
}

export function publicPredictions(racers: Racer[]) {
  // These are displayed racers, never the newer confirmed room's future flags.
  return racers.flatMap(source => {
    if (!source.flags.prediction) return [];
    const target = racers.find(racer => racer.id === source.flags.prediction);
    return target ? [{ source, target }] : [];
  });
}

export function PublicDiceSummary({room,racers,onDetail}:{room:RoomView;racers:Racer[];onDetail:(id: string, racerId?: string) => void}) {
  const dice = publicDiceBatch(room, racers);
  if (!dice) return null;
  const { actor, faces } = dice;
  return <aside className="public-dice-summary" data-testid="public-six-dice" aria-label={`${characterName(actor.characterId)}六骰公开结果`}><button type="button" className="board-avatar-button" onClick={()=>onDetail(actor.characterId,actor.id)} aria-label={`查看${characterName(actor.characterId)}技能与当前玩家`}><Avatar id={actor.characterId}/></button><div><strong>{characterName(actor.characterId)} · 六骰公开结果</strong><span>{faces.map((face,index)=><b key={index}>{face}</b>)}</span><small>{new Set(faces).size===6?'六骰均不同 · 等待重掷整组':room.waitingFor?'等待选择重复点数':'本次掷骰结果'}</small></div></aside>;
}
export function PredictionHud({ room, racers, onDetail }: { room: RoomView; racers: Racer[]; onDetail:(id: string, racerId?: string) => void }) {
  if (room.phase !== 'race') return null;
  const predictions = publicPredictions(racers);
  if (!predictions.length) return null;
  const ownerText = (racer: Racer) => { const owner = room.players.find(player => player.id === racer.playerId); return `${(owner?.seat ?? 0) + 1}号 · ${owner?.id === room.selfId ? '你' : owner?.name ?? '选手'}`; };
  return <aside className="prediction-hud" data-testid="prediction-hud" aria-label="本场冠军预测" aria-live="polite"><span className="prediction-hud-title" title="冠军预测"><Icon kind="trophy" size={17} /><span className="sr-only">冠军预测</span></span><div className="prediction-hud-list">{predictions.map(({ source, target }) => <div key={source.id} className={`prediction-chip ${source.eliminated ? 'is-inactive' : ''}`} data-prediction-source={source.id} data-prediction-target={target.id} aria-label={`${ownerText(source)}的${characterName(source.characterId)}预测${ownerText(target)}的${characterName(target.characterId)}夺冠${source.eliminated ? '，预测已失效' : ''}`}>
    <button type="button" className="prediction-avatar board-avatar-button" onClick={() => onDetail(source.characterId, source.id)} aria-label={`查看${characterName(source.characterId)}技能与当前玩家`}><Avatar id={source.characterId} /><b>{(room.players.find(player => player.id === source.playerId)?.seat ?? 0) + 1}</b></button><Icon kind="arrow" size={16} /><button type="button" className="prediction-avatar board-avatar-button" onClick={() => onDetail(target.characterId, target.id)} aria-label={`查看预测目标${characterName(target.characterId)}技能与当前玩家`} title={characterName(target.characterId)}><Avatar id={target.characterId} /><b>{(room.players.find(player => player.id === target.playerId)?.seat ?? 0) + 1}</b></button>{source.eliminated && <em>已失效</em>}
  </div>)}</div></aside>;
}
