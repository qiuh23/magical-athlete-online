import { RebuiltScenery } from './environment/RebuiltScenery.js';
import { ExpansionScenery } from './ExpansionScenery.js';
import { expansionTileSize } from './expansion-layout.js';
import { BridgesRoads, BridgeRouteBadges } from './BridgesStructure.js';
import { useEffect, useMemo } from 'react';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TRACKS, type TrackId } from '../../shared/tracks.js';
import { nextTrackNodes } from '../../shared/track-topology.js';
import { boardPoint, trackNodeIds } from './math.js';
import { buildTileOverlay, drawSpecialTile } from './tile-art.js';
import { tileLabelAtlasCellSize } from './environment/tile-finish.js';

function drawTopologyNodeTile(context: CanvasRenderingContext2D, size: number, id: number, finish: number, remaining?: number) {
  context.save();
  context.scale(size / 256, size / 256);
  if(remaining!==undefined){context.strokeStyle='rgba(116,81,45,.14)';context.lineWidth=2;for(let y=15;y<256;y+=36){context.beginPath();context.moveTo(0,y);context.lineTo(256,y);context.stroke()}}
  context.fillStyle = '#173f37'; context.textAlign = 'center'; context.textBaseline = 'middle';
  context.font = '900 55px "Microsoft YaHei", sans-serif';
  context.fillText(id === 0 ? '起点' : id === finish ? '终点' : String(id), 128, 94);
  if (remaining !== undefined && id !== 0 && id !== finish) {
    context.font = '700 26px "Microsoft YaHei", sans-serif'; context.fillText(`距终点 ${remaining}`, 128, 185);
  }
  if (id === 0 || id === finish) for (let i = 0; i < 10; i++) {
    context.fillStyle = i % 2 ? '#fff9db' : '#173f37'; context.fillRect(18 + i * 22, 213, 22, 17);
  }
  context.restore();
}

export function buildTopologyTiles(track: TrackId) {
  const definition = TRACKS[track];
  const geometries = new Map<number, RoundedBoxGeometry>();
  const tiles = trackNodeIds(track)
    .sort((a, b) => (definition.nodes?.[a]?.y ?? 0) - (definition.nodes?.[b]?.y ?? 0))
    .map(id => {
      const size = expansionTileSize(track, id);
      let geometry = geometries.get(size);
      if (!geometry) {
        geometry = new RoundedBoxGeometry(size, .14, size, 2, .04);
        geometries.set(size, geometry);
      }
      return { id, size, point: boardPoint(id, false, track), geometry };
    });
  return { tiles, dispose() { for (const geometry of geometries.values()) geometry.dispose(); } };
}

export function buildTopologyTileLabels(track: TrackId, tiles: ReadonlyArray<Pick<TopologyTileData, 'id' | 'point' | 'size'>>, lowQuality: boolean, compact: boolean) {
  const definition = TRACKS[track];
  return buildTileOverlay(tiles.map(({ id, point, size }) => {
    const special = definition.specials[id];
    return {
      center: [point[0], point[1] + .01, point[2]],
      size: size * .92,
      draw(context, size) {
        if (special) {
          const next = nextTrackNodes(definition, id, Math.sign(special.move ?? 1))[0];
          const toward = boardPoint(next ?? id, false, track);
          const angle = Math.atan2(-(toward[0] - point[0]), -(toward[2] - point[2]));
          drawSpecialTile(context, size, special.kind, special.move, id, angle, special.points, special.to);
        } else {
          drawTopologyNodeTile(context, size, id, definition.finish, track === 'boardwalks' ? definition.remaining?.[id] : undefined);
        }
      },
    };
  }), tileLabelAtlasCellSize(lowQuality, compact), lowQuality);
}

type TopologyTileData = ReturnType<typeof buildTopologyTiles>['tiles'][number];

function TopologyTile({ track, tile: { id, point, size, geometry }, triggered }: { track: TrackId; tile: TopologyTileData; triggered: boolean }) {
  const definition = TRACKS[track];
  const source = definition.nodes?.[id]?.color;
  const soft:Record<string,string>={'#f34b22':'#e99d7e','#639fd0':'#97beca','#509542':'#9eba84','#e9b51b':'#e9c77b','#ce85ba':'#c6a5c7'};
  const color = id===0?'#82c5ae':id===definition.finish?'#efb15a':track==='bridges'?point[1]>.3?'#e7c68f':'#90b7b4':soft[source??'']??'#ead3a2';
  return <group name={`track-node-${id}`} position={point}>
    <mesh geometry={geometry} position={[0, -.07, 0]} receiveShadow castShadow>
      <meshStandardMaterial color={color} roughness={.74} emissive={color} emissiveIntensity={triggered ? .24 : 0} />
    </mesh>
    {track !== 'bridges' && (definition.nodes?.[id]?.y ?? 0) > 0 && [-1, 1].map(side => <mesh key={side} position={[side * size * .39, -(point[1] - .12) / 2, 0]} castShadow>
      <boxGeometry args={[.13, point[1] - .12, size * .8]} /><meshStandardMaterial color="#738e74" roughness={.8} />
    </mesh>)}
  </group>;
}

/** Independent courses retain every source fork and bridge; node IDs never draw the edges. */
export function TopologyStadium({ track, compact, labelCompact = compact, triggered, lowQuality, environmentReady=false }: { track: TrackId; compact: boolean; labelCompact?: boolean; triggered: Set<number>; lowQuality:boolean; environmentReady?:boolean }) {
  const kit = useMemo(() => buildTopologyTiles(track), [track]);
  const labels = useMemo(() => buildTopologyTileLabels(track, kit.tiles, lowQuality, labelCompact), [track, kit, lowQuality, labelCompact]);
  useEffect(() => () => kit.dispose(), [kit]);
  useEffect(() => () => labels.dispose(), [labels]);
  return <group rotation={[0, compact ? -Math.PI / 2 : 0, 0]} name={`topology-stadium-${track}`}>
    {environmentReady ? <RebuiltScenery track={track} lowQuality={lowQuality} mode="route"/> : <ExpansionScenery track={track} lowQuality={lowQuality}/>}
    {track === 'bridges' && <><BridgesRoads/><BridgeRouteBadges/></>}
    {kit.tiles.map(tile => <TopologyTile key={tile.id} {...{ track, tile }} triggered={triggered.has(tile.id)} />)}
    <primitive object={labels.mesh} dispose={null} />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.925, 0]} receiveShadow><planeGeometry args={[240, 240]} /><meshStandardMaterial color="#e3dcca" roughness={1} /></mesh>
  </group>;
}
