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
  const mechanisms = [
    kinds.has('warp') && '传送',
    track.twistBoundary && '变化卡',
    !!track.bridges?.length && '高架',
    kinds.has('trip') && '绊倒',
    kinds.has('arrow') && '位移',
    kinds.has('star') && '积分',
  ].filter(Boolean).join(' · ');
  const corners = [track.firstCorner >= 0 ? `第一弯道 ${track.firstCorner} 格` : '', track.secondCorner >= 0 ? `第二弯道 ${track.secondCorner} 格` : ''].filter(Boolean);
  return <section className="selection-track-preview" data-testid="selection-track-preview" data-track={room.track} aria-label="本场地图预览">
    <div className="selection-track-bar">
      <div className="selection-track-map"><TrackThumbnail id={room.track} /></div>
      <div className="selection-track-summary">
        <span className="selection-track-kicker">第 {Math.max(1, room.round)} 场</span>
        <h2>{track.name}</h2>
        {mechanisms && <span className="selection-track-mechanisms" title={mechanisms}>{mechanisms}</span>}
      </div>
      <details className="selection-track-more" data-testid="selection-track-details">
        <summary aria-label="地图详情">详情</summary>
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
          {kinds.has('warp') && <div className="selection-track-portals"><h3>传送配对</h3><PortalPairList track={room.track} /></div>}
        </div>
      </details>
    </div>
  </section>;
}
