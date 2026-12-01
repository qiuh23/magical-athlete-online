import { TRACK_CATALOG } from '../shared/competition.js';
import { TRACKS } from '../shared/tracks.js';
import type { RoomView } from '../shared/types.js';
import { TrackThumbnail } from './CompetitionFields.js';
import { PortalPairList } from './PortalGuide.js';

/** Compact single-row track preview for secret selection; full legend and portal
 * pairs expand on demand so the athlete grid stays above the fold. */
export function TrackPreview({ room }: { room: Pick<RoomView, 'track' | 'round'> }) {
  const track = TRACKS[room.track], catalog = TRACK_CATALOG[room.track];
  const kinds = new Set(Object.values(track.specials).map(space => space.kind));
  const corners = [track.firstCorner >= 0 ? `第一弯道 ${track.firstCorner} 格` : '', track.secondCorner >= 0 ? `第二弯道 ${track.secondCorner} 格` : ''].filter(Boolean);
  const mechanismTags: { key: string; cls?: string; mark: string; label: string }[] = [];
  if (kinds.has('star')) mechanismTags.push({ key: 'star', mark: '★', label: '积分格' });
  if (kinds.has('trip')) mechanismTags.push({ key: 'trip', mark: '!', label: '绊倒格' });
  if (kinds.has('arrow')) mechanismTags.push({ key: 'arrow', mark: '±', label: '位移格' });
  if (kinds.has('warp')) mechanismTags.push({ key: 'warp', mark: '↔', label: '漩涡传送' });
  if (track.twistBoundary) mechanismTags.push({ key: 'twist', cls: 'preview-twist', mark: '扭', label: '变化卡' });
  if (track.bridges?.length) mechanismTags.push({ key: 'bridge', cls: 'preview-bridge', mark: '▣', label: '高架桥' });

  return <section className="selection-track-preview" data-testid="selection-track-preview" data-track={room.track} aria-label="本场地图预览">
    <div className="selection-track-bar">
      <div className="selection-track-map"><TrackThumbnail id={room.track} /></div>
      <div className="selection-track-summary">
        <div className="selection-track-heading">
          <span className="selection-track-kicker">第 {room.round} 场</span>
          <h2>{track.name} <small>{catalog.name}</small></h2>
        </div>
        <div className="selection-track-tags" aria-label="本场关键机制">
          {mechanismTags.map(tag => <span key={tag.key}><b className={tag.cls}>{tag.mark}</b>{tag.label}</span>)}
        </div>
      </div>
      <details className="selection-track-more" data-testid="selection-track-details">
        <summary>{kinds.has('warp') ? '地图详情 · 传送配对' : '展开地图详情'}</summary>
        <div className="selection-track-expanded">
          <p className="selection-track-description">{catalog.description}</p>
          {!!corners.length && <p className="selection-track-corners">{corners.join(' · ')}</p>}
          <div className="selection-track-legend" aria-label="地图图例">
            <span><b className="preview-start">起</b>起点</span><span><b className="preview-finish">终</b>终点</span>
            {kinds.has('star') && <span><b>★ / 数字</b>积分</span>}
            {kinds.has('trip') && <span><b>!</b>绊倒</span>}
            {kinds.has('arrow') && <span><b>＋ / −</b>位移</span>}
            {kinds.has('warp') && <span><b>↔</b>同字母配对传送</span>}
            {track.twistBoundary && <span><b className="preview-twist">扭</b>变化卡边界</span>}
            {!!track.bridges?.length && <span><b className="preview-bridge">▣</b>白边为高架路段</span>}
          </div>
          {kinds.has('warp') && <PortalPairList track={room.track}/>}
        </div>
      </details>
    </div>
  </section>;
}
