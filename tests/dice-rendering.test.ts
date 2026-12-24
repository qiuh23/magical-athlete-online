import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createDicePips,DiceThrowPlayback} from '../src/client/scene/dice-rendering.js';
import { spotlight } from './helpers/dice-spotlight-harness.js';
import {beatCompletionTime,diceResultReadMs,type PresentationBeat} from '../src/client/presentation.js';

const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
test('merged enamel pips retain every original sphere vertex, normal and index',()=>{
  const kit=createDicePips(),sphere=new THREE.SphereGeometry(.065,12,8);
  // Independent reference is the pre-optimization JSX, including face orientation.
  const patterns:Record<number,number[][]>={1:[[0,0]],2:[[-.24,.24],[.24,-.24]],3:[[-.24,.24],[0,0],[.24,-.24]],4:[[-.24,.24],[.24,.24],[-.24,-.24],[.24,-.24]],5:[[-.24,.24],[.24,.24],[0,0],[-.24,-.24],[.24,-.24]],6:[[-.24,.26],[.24,.26],[-.24,0],[.24,0],[-.24,-.26],[.24,-.26]]};
  const sides:[number,number[],number[]][]=[[1,[0,.501,0],[-Math.PI/2,0,0]],[6,[0,-.501,0],[Math.PI/2,0,0]],[2,[0,0,.501],[0,0,0]],[5,[0,0,-.501],[0,Math.PI,0]],[3,[.501,0,0],[0,Math.PI/2,0]],[4,[-.501,0,0],[0,-Math.PI/2,0]]];
  const offsets={red:0,dark:0};
  for(const [value,position,rotation] of sides)for(const [x,y] of patterns[value]!){
    const group=new THREE.Group(),mesh=new THREE.Mesh(sphere);group.position.fromArray(position);group.rotation.set(rotation[0]!,rotation[1]!,rotation[2]!);mesh.position.set(x!,y!,.005);mesh.scale.set(1,1,.28);group.add(mesh);group.updateMatrixWorld(true);
    const name=value===1?'red':'dark',geometry=name==='red'?kit.redGeometry:kit.darkGeometry,offset=offsets[name],reference=sphere.clone().applyMatrix4(mesh.matrixWorld);
    for(const attribute of ['position','normal','uv']){const a=geometry.getAttribute(attribute),b=reference.getAttribute(attribute);for(let i=0;i<b.array.length;i++)close(a.array[offset*a.itemSize+i]!,b.array[i]!);}
    for(let i=0;i<sphere.index!.count;i++)assert.equal(geometry.index!.getX(offset/sphere.attributes.position!.count*sphere.index!.count+i),sphere.index!.getX(i)+offset);
    offsets[name]+=sphere.attributes.position!.count;reference.dispose();
  }
  assert.equal(offsets.red,sphere.attributes.position!.count);assert.equal(offsets.dark,20*sphere.attributes.position!.count);
  assert.equal(kit.redMaterial.color.getHexString(),'d93a2b');assert.equal(kit.darkMaterial.color.getHexString(),'1c3444');
  for(const m of [kit.redMaterial,kit.darkMaterial]){assert.equal(m.roughness,.24);assert.equal(m.metalness,.04);assert.equal(m.transparent,false);}
  kit.dispose();sphere.dispose();
});

test('playback starts on a drawable frame and only acknowledges a rendered endpoint once',()=>{
  const p=new DiceThrowPlayback();assert.equal(p.afterRender(),false);
  assert.equal(p.sample(5000,1500,false),0);assert.equal(p.sample(5750,1500,false),.5);assert.equal(p.afterRender(),false);
  assert.equal(p.sample(6500,1500,false),1);assert.equal(p.acknowledged,false);assert.equal(p.afterRender(),true);assert.equal(p.afterRender(),false);
  assert.equal(new DiceThrowPlayback().sample(9000,1500,true),1);
});

for(const scenario of [{count:1},{count:2},{count:6},{paired:true}])test(`shipping ${JSON.stringify(scenario)} dice: first visible frame, final paint, demand read window and repeat`,()=>{
  const h=spotlight(scenario),count=scenario.paired?2:scenario.count!;
  const throwMs=Math.min(scenario.paired?1800:h.props.durationMs,h.props.durationMs-h.props.resultReadMs);
  h.tick(1000);assert.equal(h.tree().props['data-up-face'],'');assert.equal(h.canvas().props.frameloop,'always');
  h.frame();for(const die of h.dieTrees())assert.notEqual(die.props.ref.current.position.y,0);
  h.frame(throwMs/2);assert.equal(h.canvas().props.frameloop,'always');assert.deepEqual(h.announced,[]);
  h.frame(throwMs/2);assert.equal(h.canvas().props.frameloop,'demand');assert.equal(h.dieTrees().length,count);
  for(const die of h.dieTrees()){assert.equal(die.props.children.length,3);close(die.props.ref.current.position.y,.44);const pips=die.props.children.slice(1);assert.ok(pips.every((mesh:any)=>mesh.props.geometry&&mesh.props.material&&mesh.props.dispose===null));}
  h.raf();assert.deepEqual(h.announced,[]);h.raf();assert.deepEqual(h.announced,['roll:1']);
  const beat={kind:scenario.paired?'duel-dice':'dice',faces:h.props.faces} as PresentationBeat;const settledAt=h.now();
  assert.equal(diceResultReadMs(beat),h.props.resultReadMs);assert.equal(beatCompletionTime(beat,0,h.props.durationMs,settledAt),settledAt+h.props.resultReadMs);
  h.tick(h.props.resultReadMs-1);assert.equal(h.canvas().props.frameloop,'demand');
  h.props.beatKey='roll:2';h.props.startedAt=h.now();h.render();assert.equal(h.canvas().props.frameloop,'always');assert.equal(h.tree().props['data-up-face'],'');
  h.frame();h.frame(throwMs);h.raf();h.raf();assert.deepEqual(h.announced,['roll:1','roll:2']);h.unmount();
});

test('actual pause freezes throw; skip cancels acknowledgement; new dice do not inherit terminal state',()=>{
  const h=spotlight();h.frame();h.frame(500);const before=h.dieTrees()[0].props.ref.current.position.clone();
  h.clock.setPaused(true);h.props.paused=true;h.render();h.frame(5000);assert.ok(before.equals(h.dieTrees()[0].props.ref.current.position));assert.equal(h.canvas().props.frameloop,'demand');assert.deepEqual(h.announced,[]);
  h.clock.setPaused(false);h.props.paused=false;h.render();h.frame(1000);assert.equal(h.canvas().props.frameloop,'demand');h.raf();
  h.props.active=false;h.props.beatKey=undefined;h.render();h.raf();assert.deepEqual(h.announced,[]);assert.equal(h.canvas().props.frameloop,'never');
  h.props.active=true;h.props.beatKey='new';h.render();assert.equal(h.canvas().props.frameloop,'always');h.unmount();
});

test('reduced motion remains immediate and hidden-tab RAF wake keeps one result acknowledgement',()=>{
  const h=spotlight({count:6,reduced:true});assert.equal(h.canvas().props.frameloop,'demand');h.frame();
  h.tick(10000);assert.deepEqual(h.announced,[]);h.raf();h.raf();assert.deepEqual(h.announced,['roll:1']);h.raf();assert.deepEqual(h.announced,['roll:1']);h.unmount();
});

test('renderer failure still reveals authority-confirmed numbers without a successful draw',()=>{
  const h=spotlight();h.boundary().props.onFailure();h.render();h.tick(1500);assert.equal(h.tree().props['data-up-face'],5);h.raf();h.raf();assert.deepEqual(h.announced,['roll:1']);h.unmount();
});

test('ivory dice and felt tray retain renderer settings and two batched pip meshes per die',()=>{
  const h=spotlight({count:6}),canvas=h.canvas().props;assert.equal(canvas.shadows,true);assert.deepEqual([...canvas.dpr],[1,1.5]);assert.equal(canvas.gl.antialias,true);assert.equal(canvas.gl.alpha,true);
  assert.deepEqual([...canvas.camera.position],[3.7,6.5,5]);assert.equal(canvas.camera.fov,38);
  const [ambient] = h.trayNodes('ambientLight'), [hemi] = h.trayNodes('hemisphereLight');
  const [key, rim] = h.trayNodes('directionalLight');
  assert.equal(ambient.props.intensity, .55);
  assert.deepEqual([...hemi.props.args], ['#fff6e4', '#2c4a4c', .65]);
  assert.deepEqual([key.props.color, key.props.intensity, ...key.props.position], ['#fff0d2', 2.8, -3, 8, 4]);
  assert.deepEqual([rim.props.color, rim.props.intensity, ...rim.props.position], ['#b8d6ff', .9, 4, 4, -4]);
  assert.equal(key.props.castShadow, true);
  assert.deepEqual([...key.props['shadow-mapSize']], [512,512]);
  assert.equal(key.props['shadow-normalBias'], .02);
  assert.equal(key.props['shadow-radius'], 2.2);
  const [felt, ...rails] = h.trayNodes('meshPhysicalMaterial').map(node => node.props);
  assert.deepEqual([felt.color, felt.roughness, felt.sheen, felt.sheenRoughness, felt.sheenColor], ['#275258', .92, .52, .82, '#4e8a8f']);
  assert.equal(rails.length, 4);
  for (const rail of rails) assert.deepEqual([rail.color, rail.roughness, rail.clearcoat, rail.clearcoatRoughness], ['#d4a460', .42, .28, .26]);
  for (const die of h.dieTrees()) {
    const box = die.props.children[0].props, body = box.children.props;
    assert.deepEqual([box.radius, box.smoothness, box.children.type], [.115, 4, 'meshPhysicalMaterial']);
    assert.deepEqual([body.color, body.roughness, body.metalness, body.clearcoat, body.clearcoatRoughness, body.specularIntensity], ['#fff7e2', .18, .02, .82, .12, .65]);
  }
  // Five original tray meshes plus the new light pool and three meshes per die.
  assert.equal(6*22+5,137);
  assert.equal(h.dieTrees().reduce((n,die)=>n+die.props.children.length,5),23);
  assert.equal(h.pool().type, 'mesh');
  h.unmount();
});

test('one warm pool texture per tray survives rerenders and is disposed on removal', () => {
  for (const shared of [false, true]) {
    const h = spotlight({ shared });
    const pool = h.pool().props, material = pool.children[1].props;
    assert.equal(pool.position[1], -.055);
    assert.equal(material.depthWrite, false);
    assert.equal(material.blending, THREE.AdditiveBlending);
    assert.ok(material.map instanceof THREE.CanvasTexture);
    assert.deepEqual(h.poolStops, [[0, 'rgba(255, 244, 212, 0.34)'], [.55, 'rgba(255, 244, 212, 0.14)'], [1, 'rgba(255, 244, 212, 0)']]);
    let disposals = 0;
    material.map.addEventListener('dispose', () => disposals++);
    h.render();
    assert.equal(h.pool().props.children[1].props.map, material.map);
    assert.equal(disposals, 0);
    if (shared) {
      h.props.active = false;
      h.render();
      assert.equal(disposals, 1);
    }
    h.unmount();
    assert.equal(disposals, 1);
  }
});

for(const kind of ['lost','never-draws','stalled-after-first'] as const)test(`${kind}: bounded numeric fallback without a terminal GPU frame`,()=>{
 const h=spotlight();if(kind==='lost'){h.frame();h.loseContext();h.render();h.tick(1500);}else{if(kind==='stalled-after-first')h.frame(1000);h.tick(4000);}
 assert.equal(h.tree().props['data-up-face'],5);assert.equal(h.canvas(),undefined);h.raf();h.raf();assert.deepEqual(h.announced,['roll:1']);h.unmount();
});

test('fallback clock respects pause and renderer retry restores final dice without replaying the result',()=>{
 const h=spotlight({count:2});h.frame();h.frame(500);h.loseContext();h.render();h.clock.setPaused(true);h.props.paused=true;h.render();h.tick(5000);assert.equal(h.tree().props['data-up-faces'],'');
 h.clock.setPaused(false);h.props.paused=false;h.render();h.tick(1300);assert.equal(h.tree().props['data-up-faces'],'1,2');h.raf();h.raf();assert.deepEqual(h.announced,['roll:1']);
 h.props.rendererResetKey=1;h.render();assert.equal(h.canvas().props.frameloop,'demand');h.frame();for(const die of h.dieTrees())close(die.props.ref.current.position.y,.44);h.raf();h.raf();assert.deepEqual(h.announced,['roll:1']);h.unmount();
});

test('speed-shortened throw and immediate final face retain independent reading windows',()=>{
 for(const duration of [1250,1000]){const h=spotlight();h.props.durationMs=duration;h.render();h.frame();if(duration>1000)h.frame(duration-1000);assert.equal(h.canvas().props.frameloop,'demand');h.raf();h.raf();assert.deepEqual(h.announced,['roll:1']);assert.equal(h.props.resultReadMs,1000);h.unmount();}
});

test('normal-motion tab sleep and BFCache wake never classify a healthy canvas as failed',()=>{
 for(const mode of ['visibility','pageshow']){const h=spotlight();h.frame();h.frame(500);if(mode==='visibility')h.visibility(true);
 // BFCache suspends timers too: this test emits pageshow before checking them.
 if(mode==='visibility')h.tick(20000);else{h.clock.setPaused(true);h.tick(20000);h.clock.setPaused(false);}
 assert.ok(h.canvas());assert.equal(h.tree().props['data-up-face'],'');if(mode==='visibility')h.visibility(false);else h.pageshow();
 h.frame(mode==='pageshow'?1000:0);assert.ok(h.canvas());assert.equal(h.canvas().props.frameloop,'demand');h.raf();h.raf();assert.deepEqual(h.announced,['roll:1']);
 h.props.beatKey='roll:2';h.props.startedAt=h.clock.now();h.render();assert.equal(h.canvas().props.frameloop,'always');h.frame();h.frame(1500);h.raf();h.raf();assert.deepEqual(h.announced,['roll:1','roll:2']);h.unmount();}
});
