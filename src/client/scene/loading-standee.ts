import { BoxGeometry, CanvasTexture, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CHARACTER_BY_ID } from '../../shared/characters.js';
import { assetUrl } from '../assets/asset-url.js';

const portraitAliases = new Map([['bite-mark-were', 'bite-mark'], ['hog-knight-hog', 'hog-knight']]);
const portraitId = (id: string) => portraitAliases.get(id) ?? id;

export function standeePortraitUrl(characterId: string) {
  const id = portraitId(characterId);
  const character = Object.hasOwn(CHARACTER_BY_ID, id) ? CHARACTER_BY_ID[id] : undefined;
  return character && `/avatars/${character.edition ?? 'original'}/${id}.svg`;
}

export const standeeLayout = {
  foot: [0, .0275, 0],
  rim: [0, .34, 0],
  plaque: [0, .34, 0],
  front: [0, .36, .024],
  back: [0, .36, -.024],
} satisfies Record<string, [number, number, number]>;

export function createStandeeGeometry() {
  return {
    foot: new BoxGeometry(.34, .055, .11),
    rim: new RoundedBoxGeometry(.51, .57, .028, 2, .013),
    plaque: new RoundedBoxGeometry(.48, .54, .044, 2, .020),
    portrait: new PlaneGeometry(.42, .42),
  };
}

export function createStandeeTrim(color: string) {
  return {
    foot: new MeshStandardMaterial({ color, roughness: .50 }),
    rim: new MeshStandardMaterial({ color, roughness: .48 }),
  };
}

export function createStandeePortrait(characterId: string) {
  const material = new MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false });
  const listeners = new Set<() => void>();
  const size = 256;
  const canvas = typeof document === 'undefined' ? undefined : document.createElement('canvas');
  let image: HTMLImageElement | undefined;
  if (canvas) {
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (context) {
      const id = portraitId(characterId);
      const label = CHARACTER_BY_ID[id]?.nameZh ?? id;
      const crest = Array.from(label).slice(0, 4).join('') || '?';
      context.beginPath();
      context.arc(128, 128, 106, 0, Math.PI * 2);
      context.fillStyle = '#f4dfb7';
      context.fill();
      context.lineWidth = 4;
      context.strokeStyle = '#c58b58';
      context.stroke();
      context.fillStyle = '#563824';
      context.font = 'bold 54px system-ui, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(crest, 128, 128, 186);

      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      material.map = texture;

      const url = standeePortraitUrl(characterId);
      if (url && typeof Image !== 'undefined') {
        image = new Image();
        image.onload = () => {
          if (!image?.naturalWidth || !image.naturalHeight) return;
          const scale = 240 / Math.max(image.naturalWidth, image.naturalHeight);
          const width = image.naturalWidth * scale;
          const height = image.naturalHeight * scale;
          context.clearRect(0, 0, size, size);
          context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
          texture.needsUpdate = true;
          listeners.forEach(listener => listener());
        };
        image.src = assetUrl(url);
      }
    }
  }
  return {
    material,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    dispose() {
      if (image) image.onload = null;
      listeners.clear();
      material.map?.dispose();
      material.dispose();
    },
  };
}
