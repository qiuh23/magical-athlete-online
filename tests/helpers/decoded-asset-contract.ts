import { createHash } from 'node:crypto';
import { Box3, InterleavedBufferAttribute, Mesh, type BufferAttribute, type BufferGeometry } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export function decodeAsset(bytes: Buffer<ArrayBuffer>) {
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
}

const sha256 = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const rawBytes = (array: Float32Array | BufferAttribute['array']) =>
  Buffer.from(array.buffer, array.byteOffset, array.byteLength);

function attributeSignature(attribute: BufferAttribute | InterleavedBufferAttribute) {
  const { array, count, itemSize, normalized } = attribute;
  const bytes = rawBytes(array);
  const itemBytes = itemSize * array.BYTES_PER_ELEMENT;
  let packed = bytes;
  if (attribute instanceof InterleavedBufferAttribute) {
    const offset = attribute.offset * array.BYTES_PER_ELEMENT;
    const stride = attribute.data.stride * array.BYTES_PER_ELEMENT;
    packed = Buffer.alloc(count * itemBytes);
    for (let i = 0; i < count; i++) {
      const start = offset + i * stride;
      bytes.copy(packed, i * itemBytes, start, start + itemBytes);
    }
  }
  return [array.constructor.name, count, itemSize, normalized, sha256(packed)];
}

export function decodedAssetContract({ scene, animations }: GLTF) {
  scene.updateMatrixWorld(true);
  const { min, max } = new Box3().setFromObject(scene, true);
  const bounds: number[][] = [min.toArray(), max.toArray()];
  let triangles = 0;
  const nodes: unknown[] = [];
  scene.traverse(node => {
    nodes.push([node.name, node.parent?.name, node.type, node.children.length, node.matrix.elements]);
    if (!(node instanceof Mesh)) return;
    const geometry: BufferGeometry = node.geometry;
    const { index, attributes, morphAttributes, morphTargetsRelative } = geometry;
    triangles += (index?.count ?? attributes.position.count) / 3;
    nodes.push({
      indices: index && attributeSignature(index),
      attributes: Object.keys(attributes).sort().map(name => [name, attributeSignature(attributes[name])]),
      morphs: Object.entries(morphAttributes).sort().map(([name, values]) => [name, values?.map(attributeSignature)]),
      morphTargetsRelative,
      morphTargetDictionary: node.morphTargetDictionary,
      morphTargetInfluences: node.morphTargetInfluences,
    });
  });
  return {
    triangles,
    bounds,
    geometryAndJoints: sha256(JSON.stringify(nodes)),
    clips: animations.map(clip => ({
      name: clip.name,
      duration: clip.duration,
      tracks: sha256(JSON.stringify(clip.tracks.map(track => [
        track.name, track.ValueTypeName, track.getInterpolation(),
        sha256(rawBytes(track.times)), sha256(rawBytes(track.values)),
      ]))),
    })),
  };
}
