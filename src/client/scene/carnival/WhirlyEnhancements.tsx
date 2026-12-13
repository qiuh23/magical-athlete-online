import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, Matrix4, OctahedronGeometry, TorusGeometry } from 'three';
import { venueBatches } from './batches.js';
import { whirlyPortalAnchors, type Rail } from './venue-layout.js';
import { crowdTime, type CrowdMotion } from './spectators.js';

interface Props extends CrowdMotion {
  rails: Rail[];
  compact: boolean;
  lowQuality: boolean;
  reversed?: boolean;
}
export function buildWhirlyAccents({ rails, compact, lowQuality, reducedMotion, reversed }: Props) {
  const { root, batch, color, dummy, local, dispose } = venueBatches(lowQuality);
  const anchors = whirlyPortalAnchors(compact);
  const still = lowQuality || reducedMotion;
  const perPortal = still ? 0 : compact ? 3 : 6;
  const tilt = 14 * Math.PI / 180, haloRadius = .88;
  // Instance scaling gives the two rims 37 mm and 41 mm tubes.
  const hoops = batch('portal-spirals', new TorusGeometry(1, .047, 6, compact ? 24 : 40, Math.PI * 1.73), anchors.length * 2);
  const pearls = perPortal ? batch('portal-pearls', new OctahedronGeometry(.065, 1), anchors.length * perPortal) : null;
  // Standard materials share one emissive uniform. Tint it with the
  // instance colour so all six pairs can stay in one draw call.
  hoops.material.emissive.set('#ffffff');
  hoops.material.emissiveIntensity = .55;
  hoops.material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb;');
  };
  if (pearls) {
    pearls.material.emissive.set('#fff5cd');
    pearls.material.emissiveIntensity = .65;
  }
  anchors.forEach(({ color: hex }, i) => {
    hoops.setColorAt(2 * i, color.set(hex));
    hoops.setColorAt(2 * i + 1, color);
    for (let j = 0; j < perPortal; j++) pearls!.setColorAt(i * perPortal + j, color.set(j % 2 ? '#fff3a8' : '#fffefa'));
  });

  const box = new BoxGeometry();
  const track = batch('coaster-rails', box, rails.length * 2);
  const posts = batch('coaster-posts', box, rails.length * 2);
  const arrows = batch('coaster-flow', box, rails.length * 2);
  const poses = rails.map(({ position, yaw, length, rise, phase }, i) => {
    const basis = new Matrix4().makeRotationY(yaw).setPosition(...position);
    const slope = new Matrix4().makeRotationZ(Math.atan2(rise, length));
    const run = Math.hypot(length, rise);
    for (let j = 0; j < 2; j++) {
      const side = j ? 1 : -1, at = 2 * i + j;
      dummy.position.set(0, j ? -.125 : 0, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(run, j ? .046 : .088, j ? .065 : .204);
      dummy.updateMatrix();
      track.setMatrixAt(at, local.copy(basis).multiply(slope).multiply(dummy.matrix));
      track.setColorAt(at, color.set(j ? '#ffc234' : phase % 4 < 2 ? '#18a8aa' : '#fa6254'));
      const h = position[1] + side * rise * .39 + .92;
      dummy.position.set(side * length * .39, h / 2 - .92 - position[1], 0);
      dummy.scale.set(.087, h, .087);
      dummy.updateMatrix();
      posts.setMatrixAt(at, local.multiplyMatrices(basis, dummy.matrix));
      posts.setColorAt(at, color.set('#386d70'));
      arrows.setColorAt(at, color.set('#fff4b1'));
    }
    return basis.multiply(slope);
  });
  const direction = reversed ? -1 : 1;
  let resting = false;
  function sample(time?: number) {
    if (still) time = undefined;
    if (resting && time === undefined) return;
    resting = time === undefined;
    const t = time ?? 0;
    anchors.forEach(({ position: [x, y, z], node, partner }, i) => {
      const spin = t * (node < partner ? 1 : -1) + i * .63;
      for (let j = 0; j < 2; j++) {
        dummy.position.set(x, y + (j ? .28 : .10), z);
        dummy.rotation.set(-Math.PI / 2 + (j ? tilt : 0), 0, j ? -spin * 1.38 : spin);
        dummy.scale.setScalar(j ? haloRadius : .78);
        dummy.updateMatrix();
        hoops.setMatrixAt(2 * i + j, dummy.matrix);
      }
      for (let j = 0; j < perPortal; j++) {
        const angle = spin * 1.38 + j * Math.PI * 2 / perPortal;
        const depth = haloRadius * Math.sin(angle);
        dummy.position.set(x + haloRadius * Math.cos(angle), y + .28 - depth * Math.sin(tilt), z + depth * Math.cos(tilt));
        dummy.rotation.set(0, angle, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        pearls!.setMatrixAt(i * perPortal + j, dummy.matrix);
      }
    });
    hoops.instanceMatrix.needsUpdate = true;
    if (pearls) pearls.instanceMatrix.needsUpdate = true;
    poses.forEach((pose, i) => {
      const phase = rails[i].phase;
      const u = direction * (resting ? 0 : ((t * .83 + phase * .25) % 1 - .5) * .94);
      for (let j = 0; j < 2; j++) {
        const side = j ? 1 : -1;
        dummy.position.set(u, .054, side * .044);
        dummy.rotation.set(0, side * direction * .66, 0);
        dummy.scale.set(.149, .018, .032);
        dummy.updateMatrix();
        arrows.setMatrixAt(i * 2 + j, local.multiplyMatrices(pose, dummy.matrix));
      }
    });
    arrows.instanceMatrix.needsUpdate = true;
  }
  sample();
  return { root, sample, dispose };
}

export function WhirlyEnhancements(props: Props) {
  const { rails, compact, lowQuality, reducedMotion, reversed } = props;
  const kit = useMemo(() => buildWhirlyAccents({ rails, compact, lowQuality, reducedMotion, reversed }),
    [rails, compact, lowQuality, reducedMotion, reversed]);
  useEffect(() => () => kit.dispose(), [kit]);
  useFrame(({ clock, frameloop }) => kit.sample(crowdTime(props, frameloop, clock.elapsedTime)));
  return <primitive object={kit.root} dispose={null} />;
}
