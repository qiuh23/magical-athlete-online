import * as THREE from 'three';

/** Original vector markings fill the space, including corners left visible by pawns. */
export function drawSpecialTile(context: CanvasRenderingContext2D, size: number, kind: 'star' | 'trip' | 'arrow' | 'warp', move: number | undefined, index: number, angle: number, points = 1, to?: number) {
  context.save();
  context.scale(size / 512, size / 512);
  const backward = kind === 'arrow' && (move ?? 0) < 0;
  const ink = kind === 'star' ? '#78530b' : kind === 'trip' ? '#8b2929' : backward ? '#502777' : '#155b50';
  const paper = kind === 'star' ? '#fff8bc' : kind === 'trip' ? '#fff1d7' : backward ? '#f1e1ff' : '#e1fff0';
  const background = kind === 'star' ? '#ffd34f' : kind === 'trip' ? '#ef7463' : backward ? '#bf94eb' : '#69d0b6';
  context.fillStyle = background; context.fillRect(0, 0, 512, 512);
  // Edge stripes remain visible even with the maximum crowd in the middle.
  context.save(); context.beginPath(); context.rect(20, 20, 472, 472); context.clip();
  context.strokeStyle = ink; context.globalAlpha = .14; context.lineWidth = 17;
  for (let offset = -520; offset <= 1040; offset += 70) { context.beginPath(); context.moveTo(offset, 0); context.lineTo(offset + 512, 512); context.stroke(); }
  context.restore();
  context.save(); context.translate(256, 256);
  context.fillStyle = paper; context.strokeStyle = ink; context.lineJoin = 'round'; context.lineWidth = 12;
  if (kind === 'star') {
    context.beginPath();
    for (let point = 0; point < 10; point++) { const theta = -Math.PI / 2 + point * Math.PI / 5, radius = point % 2 ? 88 : 192; const x = Math.cos(theta) * radius, y = Math.sin(theta) * radius; if (!point) context.moveTo(x, y); else context.lineTo(x, y); }
    context.closePath(); context.fill(); context.stroke();
    context.fillStyle = ink; context.font = '950 94px "Microsoft YaHei",sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText(`${points > 0 ? '+' : ''}${points}`, 0, 10);
  } else if (kind === 'trip') {
    context.beginPath(); context.moveTo(0, -180); context.lineTo(192, 156); context.lineTo(-192, 156); context.closePath(); context.fill(); context.stroke();
    context.fillStyle = ink; context.fillRect(-25, -82, 50, 124); context.beginPath(); context.arc(0, 98, 28, 0, Math.PI * 2); context.fill();
  } else if (kind === 'warp') {
    context.lineWidth = 22; context.beginPath();
    for (let step = 0; step <= 80; step++) { const theta = step / 80 * Math.PI * 5, radius = 15 + step * 2; const x = Math.cos(theta) * radius, y = Math.sin(theta) * radius; if (!step) context.moveTo(x, y); else context.lineTo(x, y); }
    context.stroke();
  } else {
    // The printed arrow follows the actual board direction, including backwards.
    context.rotate(-angle);
    context.beginPath(); context.moveTo(0, -190); context.lineTo(180, -10); context.lineTo(78, -10); context.lineTo(78, 178); context.lineTo(-78, 178); context.lineTo(-78, -10); context.lineTo(-180, -10); context.closePath(); context.fill(); context.stroke();
  }
  context.restore();
  const badge = (text: string, x: number, y: number, width: number, inverted = false) => {
    context.fillStyle = inverted ? ink : paper; context.beginPath(); context.roundRect(x, y, width, 72, 13); context.fill();
    context.strokeStyle = ink; context.lineWidth = 4; context.stroke(); context.fillStyle = inverted ? paper : ink;
    context.font = `950 ${text.length > 2 ? 39 : 48}px "Microsoft YaHei",sans-serif`; context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText(text, x + width / 2, y + 38);
  };
  const value = kind === 'star' ? `${points > 0 ? '+' : ''}${points}` : kind === 'trip' ? '绊倒' : kind === 'warp' ? `→${to ?? '?'}` : `${(move ?? 0) > 0 ? '+' : ''}${move ?? 0}`;
  badge(String(index).padStart(2, '0'), 24, 24, 86); badge(value, 356, 416, 132, true);
  context.restore();
}

export function specialTileTexture(kind: 'star' | 'trip' | 'arrow' | 'warp', move: number | undefined, index: number, angle: number, points = 1, to?: number, size = 512) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  drawSpecialTile(canvas.getContext('2d')!, size, kind, move, index, angle, points, to);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}

type TileLabel = {
  center: readonly [number, number, number];
  size: number;
  draw(context: CanvasRenderingContext2D, size: number): void;
};

export const TILE_LABEL_ATLAS_COLUMNS = 8;

export function tileLabelAtlasCell(index: number, cellSize: number, width: number, height: number) {
  const gutter = 2;
  const left = (index % TILE_LABEL_ATLAS_COLUMNS) * cellSize + gutter;
  const top = Math.floor(index / TILE_LABEL_ATLAS_COLUMNS) * cellSize + gutter;
  const size = cellSize - 2 * gutter;
  const u0 = (left + .5) / width, u1 = (left + size - .5) / width;
  const v0 = 1 - (top + size - .5) / height, v1 = 1 - (top + .5) / height;
  return { left, top, size, uvs: [u0, v0, u1, v0, u1, v1, u0, v1] };
}

export function tileLabelTexture(canvas: HTMLCanvasElement, lowQuality: boolean) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = lowQuality ? 2 : 4;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

/** Bake atlas cells and upward-facing quads in the same order. */
export function buildTileOverlay(
  labels: readonly TileLabel[],
  cellSize: 128 | 256,
  lowQuality: boolean,
  depthOffset?: Pick<THREE.MeshBasicMaterialParameters, 'polygonOffset' | 'polygonOffsetFactor' | 'polygonOffsetUnits'>,
) {
  const columns = TILE_LABEL_ATLAS_COLUMNS;
  const rows = Math.ceil(labels.length / columns);
  const canvas = document.createElement('canvas');
  canvas.width = columns * cellSize;
  canvas.height = rows * cellSize;
  const context = canvas.getContext('2d')!;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  labels.forEach(({ center: [x, y, z], size, draw }, i) => {
    const cell = tileLabelAtlasCell(i, cellSize, canvas.width, canvas.height);
    context.save();
    context.translate(cell.left, cell.top);
    context.beginPath();
    context.rect(0, 0, cell.size, cell.size);
    context.clip();
    draw(context, cell.size);
    context.restore();

    const half = size / 2, vertex = i * 4;
    positions.push(x - half, y, z + half, x + half, y, z + half, x + half, y, z - half, x - half, y, z - half);
    uvs.push(...cell.uvs);
    indices.push(vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3);
  });

  const texture = tileLabelTexture(canvas, lowQuality);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false, depthWrite: false, ...depthOffset });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.raycast = () => {};
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
