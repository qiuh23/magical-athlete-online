import { Color, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, type BufferGeometry } from 'three';

/** Geometry from the GLTF cache is borrowed. Procedural geometry and all
 * mutable materials belong to this one installation. */
export function venueBatches(lowQuality: boolean) {
  const root = new Group(), geometry = new Set<BufferGeometry>();
  const meshes: InstancedMesh<BufferGeometry, MeshStandardMaterial>[] = [];
  const dummy = new Object3D(), color = new Color(), local = new Matrix4();
  const batch = (name: string, shape: BufferGeometry, count: number, source?: MeshStandardMaterial) => {
    if (!source) geometry.add(shape);
    const material = source?.clone() ?? new MeshStandardMaterial({ roughness: .39, metalness: .15 });
    if (source && !lowQuality) material.roughness = Math.max(.26, material.roughness * .92);
    const mesh = new InstancedMesh(shape, material, count);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = !lowQuality;
    mesh.raycast = () => { };
    mesh.frustumCulled = false;
    meshes.push(mesh);
    root.add(mesh);
    return mesh;
  };
  const dispose = () => {
    for (const mesh of meshes) { mesh.dispose(); mesh.material.dispose(); }
    for (const g of geometry) g.dispose();
  };
  return { root, batch, dummy, color, local, dispose };
}
