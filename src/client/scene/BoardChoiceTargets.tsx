import { useEffect, useMemo, type RefObject } from 'react';
import { Line } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { MathUtils, QuadraticBezierCurve3, Vector3 } from 'three';
import type { TrackId } from '../../shared/tracks.js';
import type { PendingChoiceOptionView } from '../../shared/types.js';
import { Icon } from '../Icons.js';
import { CAMERA_DRAG_THRESHOLD_PX, type WorldPoint } from './camera.js';
import { boardPoint } from './math.js';

const targetBlue = '#254de4';
const selectedYellow = '#ffda27';
const ignoreRaycast = () => {};
const raised = ([x, y, z]: WorldPoint, lift: number): WorldPoint => [x, y + lift, z];

export function CellPickerHeader({ node, onClose }: { node: number; onClose: () => void }) {
  return <div className="board-cell-picker-heading">
    <strong>第 {node} 格 · 选目标</strong>
    <button type="button" aria-label="关闭候选列表" onClick={onClose}><Icon kind="close" size={16} /></button>
  </div>;
}

export function ChoiceTileTargets({ nodes, track, compact, selectedOptionId, onSelectOption }: {
  nodes: Map<number, PendingChoiceOptionView>; track: TrackId; compact: boolean; selectedOptionId?: string; onSelectOption: (id: string) => void;
}) {
  return <group name="choice-tile-targets">{[...nodes].map(([node, option]) =>
    <mesh key={node} position={raised(boardPoint(node, compact, track), .055)} rotation={[-Math.PI / 2, 0, 0]} renderOrder={10} onClick={event => {
      event.stopPropagation();
      if (event.delta <= CAMERA_DRAG_THRESHOLD_PX) onSelectOption(option.id);
    }}>
      <circleGeometry args={[.87, 32]} /><meshBasicMaterial colorWrite={false} depthWrite={false} />
      <mesh raycast={ignoreRaycast} renderOrder={11}>
        <ringGeometry args={[.69, .85, 32]} />
        <meshBasicMaterial color={selectedOptionId === option.id ? selectedYellow : targetBlue} depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
    </mesh>
  )}</group>;
}

export function ChoicePreviewArc({ from, to, swap }: { from: WorldPoint; to: WorldPoint; swap: boolean }) {
  const a = new Vector3(...raised(from, .13)), b = new Vector3(...raised(to, .13));
  const midpoint = a.clone().lerp(b, .5);
  midpoint.y = Math.max(a.y, b.y) + MathUtils.clamp(a.distanceTo(b) * .24, 1.4, 3.6);
  const points = new QuadraticBezierCurve3(a, midpoint, b).getPoints(24);
  return <group name="choice-preview-arc">
    <Line points={points} color={targetBlue} lineWidth={4} depthTest={false} depthWrite={false} toneMapped={false} raycast={ignoreRaycast} renderOrder={12} />
    {(swap ? [to, from] : [to]).map((point, index) => <mesh key={index} position={raised(point, .085)} rotation={[-Math.PI / 2, 0, 0]} raycast={ignoreRaycast} renderOrder={13}>
      <ringGeometry args={[.58, .72, 32]} /><meshBasicMaterial color={selectedYellow} depthTest={false} depthWrite={false} toneMapped={false} />
    </mesh>)}
  </group>;
}

export function CellPickerProjector({ track, compact, node, picker }: { track: TrackId; compact: boolean; node: number; picker: RefObject<HTMLDivElement | null> }) {
  const point = useMemo(() => new Vector3(...raised(boardPoint(node, compact, track), 1.45)), [track, compact, node]);
  const projected = useMemo(() => new Vector3(), []);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => { invalidate(); }, [node, invalidate]);
  useFrame(({ camera, size }) => {
    const element = picker.current;
    if (!element) return;
    projected.copy(point).project(camera);
    const { x, y, z } = projected;
    element.style.visibility = Math.abs(x) <= 1 && Math.abs(y) <= 1 && Math.abs(z) <= 1 ? 'visible' : 'hidden';
    const halfWidth = element.offsetWidth / 2;
    element.style.left = `${MathUtils.clamp((x + 1) * size.width / 2, halfWidth + 4, size.width - halfWidth - 4)}px`;
    element.style.top = `${Math.max(element.offsetHeight + 4, (1 - y) * size.height / 2)}px`;
  });
  return null;
}
