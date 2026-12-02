// Joining only identity-transform siblings with the same skin preserves bind space.
export function ensureMaterialTier(document, primitive) {
  const existing = primitive.getAttribute('_MAT_TIER');
  if (existing) {
    // Blender's collapse modifier interpolates floating point custom data.
    // Snap categorical values back to the same three shader buckets.
    for (let i = 0; i < existing.getCount(); i++) {
      const t = existing.getScalar(i);
      if (!Number.isFinite(t)) throw Error('Invalid sculpt material tier');
      existing.setScalar(i, t >= .70 ? 1 : t >= .35 ? .5 : 0);
    }
    return;
  }
  const count = primitive.getAttribute('POSITION').getCount();
  primitive.setAttribute('_MAT_TIER', document.createAccessor()
    .setType('SCALAR').setArray(new Float32Array(count)).setBuffer(document.getRoot().listBuffers()[0]));
}

export function joinCharacter(document, id, joinPrimitives) {
  const root = document.getRoot().listNodes().find(node => node.getName() === `toy_${id}`);
  const nodes = [];
  root.traverse(node => { if (node.getMesh()) nodes.push(node); });
  const primitives = nodes.flatMap(node => node.getMesh().listPrimitives());
  if (!primitives.length) throw Error('Missing sculpt mesh ' + id);
  for (const primitive of primitives) ensureMaterialTier(document, primitive);
  if (primitives.length === 1) return;
  const skin = nodes[0].getSkin();
  if (nodes.length > 1 && nodes.some(node =>
    node.getParentNode() !== nodes[0].getParentNode() || node.getSkin() !== skin || node.listChildren().length ||
    node.getTranslation().some(v => v !== 0) || node.getScale().some(v => v !== 1) ||
    node.getRotation().some((v, i) => v !== (i === 3 ? 1 : 0)))) {
    throw Error('Unsafe skinned join ' + id);
  }
  const merged = joinPrimitives(primitives);
  if (!merged.getAttribute('_MAT_TIER')) throw Error('Material tiers lost during join ' + id);
  nodes[0].setMesh(document.createMesh(id + '_sculpt').addPrimitive(merged)).setName(id + '_sculpt');
  for (const node of nodes.slice(1)) node.dispose();
}
