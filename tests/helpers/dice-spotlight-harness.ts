import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as THREE from 'three';
import { PresentationClock, wallPresentationClock } from '../../src/client/presentation-clock.js';
import { diceStageViewport, DiceStageBridge } from '../../src/client/scene/dice-stage-bridge.js';
import { createDicePips, DiceThrowPlayback } from '../../src/client/scene/dice-rendering.js';
import { diceTopRotation } from '../../src/client/scene/math.js';

/** Execute shipping JSX, hooks, useFrame and scene.onAfterRender with deterministic
 * scheduling. This proves CPU lifecycle/mesh counts, not browser layout or FPS. */
export function spotlight(options:{count?:number;paired?:boolean;reduced?:boolean;shared?:boolean}={}){
  let now=0,id=0,current='root',cursor=0,dirty=false;
  const instances=new Map<string,{slots:any[];deps:any[][];cleanup:Map<number,()=>void>}>(),pending:(()=>void)[]=[],frames=new Map<string,{priority:number;fn:(state:unknown)=>void}>();
  const rafs=new Map<number,()=>void>(),timers=new Map<number,{at:number;fn:()=>void}>(),announced:string[]=[];
  const listeners = new Map<string, Function>();
  const bridge = options.shared ? new DiceStageBridge() : undefined;
  const canvasRect = { left: 30, top: 50, width: 800, height: 600 };
  const slotRect = { left: 90, top: 150, width: 300, height: 180 };
  if (bridge) bridge.slotRef.current = { getBoundingClientRect: () => slotRect } as HTMLDivElement;
  const viewport = new THREE.Vector4(0, 0, 800, 600), scissor = viewport.clone();
  const paints: { foreground: boolean; viewport: number[]; scissor: number[]; scissorTest: boolean; autoClear: boolean; exposure: number; aspect: number | undefined }[] = [];
  let depthClears = 0, lost = false, failForeground = false;
  let renderTarget: unknown = null, activeCubeFace = 0, activeMipLevel = 0;
  const shadowTarget = { isWebGLRenderTarget: true };
  const gl = {
    domElement: {
      addEventListener: (name: string, fn: Function) => listeners.set(name, fn),
      removeEventListener: (name: string) => listeners.delete(name),
      getBoundingClientRect: () => canvasRect,
    },
    getContext: () => ({ isContextLost: () => lost }),
    getSize: (v: THREE.Vector2) => v.set(canvasRect.width, canvasRect.height),
    getViewport: (v: THREE.Vector4) => v.copy(viewport),
    getScissor: (v: THREE.Vector4) => v.copy(scissor),
    getRenderTarget: () => renderTarget,
    getActiveCubeFace: () => activeCubeFace,
    getActiveMipmapLevel: () => activeMipLevel,
    setRenderTarget: (target: unknown, face = 0, mip = 0) => { renderTarget = target; activeCubeFace = face; activeMipLevel = mip; },
    setViewport: (...args: [THREE.Vector4] | [number, number, number, number]) => args.length === 1 ? viewport.copy(args[0]) : viewport.set(...args),
    setScissor: (...args: [THREE.Vector4] | [number, number, number, number]) => args.length === 1 ? scissor.copy(args[0]) : scissor.set(...args),
    getScissorTest: () => scissorTest,
    setScissorTest: (on: boolean) => { scissorTest = on; },
    autoClear: true,
    toneMappingExposure: 1.27,
    clearDepth: () => { depthClears++; },
    render: (drawing: THREE.Scene, camera: THREE.Camera) => {
      const foreground = drawing !== scene;
      if (foreground && failForeground) {
        gl.setRenderTarget(shadowTarget, 2, 1);
        throw new Error('foreground draw failed');
      }
      paints.push({ foreground, viewport: viewport.toArray(), scissor: scissor.toArray(), scissorTest,
        autoClear: gl.autoClear, exposure: gl.toneMappingExposure, aspect: camera instanceof THREE.PerspectiveCamera ? camera.aspect : undefined });
      (drawing.onAfterRender as Function).call(drawing);
    },
  };
  let scissorTest = false;
  const poolStops: [number, string][] = [];
  function createElement(tag: string) {
    assert.equal(tag, 'canvas');
    return { getContext: () => ({
      createRadialGradient: () => ({ addColorStop: (at: number, color: string) => poolStops.push([at, color]) }),
      fillRect() {},
    }) };
  }
  const pageListeners=new Map<string,Function>(),windowListeners=new Map<string,Function>();const document={createElement,hidden:false,addEventListener:(name:string,fn:Function)=>pageListeners.set(name,fn),removeEventListener:(name:string)=>pageListeners.delete(name)};const window={addEventListener:(name:string,fn:Function)=>windowListeners.set(name,fn),removeEventListener:(name:string)=>windowListeners.delete(name)};
  const scene=new THREE.Scene();let previousDraws=0;scene.onAfterRender=()=>{previousDraws++;};const original=scene.onAfterRender;
  const instance=()=>instances.get(current)!;
  const same=(a:any[]|undefined,b:any[])=>!!a&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
  const jsx=(type:any,props:any)=>({type,props});
  const react={
    useState:(initial:any)=>{const state=instance(),at=cursor++;if(!(at in state.slots))state.slots[at]=typeof initial==='function'?initial():initial;return [state.slots[at],(value:any)=>{const next=typeof value==='function'?value(state.slots[at]):value;if(!Object.is(next,state.slots[at])){state.slots[at]=next;dirty=true;}}];},
    useRef:(initial:any)=>{const state=instance(),at=cursor++;return state.slots[at]??(state.slots[at]={current:initial});},
    useMemo:(fn:()=>any,deps:any[])=>{const state=instance(),at=cursor++;if(!same(state.deps[at],deps)){state.slots[at]=fn();state.deps[at]=deps;}return state.slots[at];},
    useCallback:(fn:any,deps:any[])=>react.useMemo(()=>fn,deps),
    useEffect:(fn:()=>any,deps:any[])=>{const state=instance(),at=cursor++;if(!same(state.deps[at],deps)){state.deps[at]=deps;pending.push(()=>{state.cleanup.get(at)?.();const done=fn();if(done)state.cleanup.set(at,done);else state.cleanup.delete(at);});}},
  };
  const rootState = { scene, gl, camera: new THREE.OrthographicCamera(), size: canvasRect, viewport: { dpr: 1 }, invalidate: () => {} };
  const exports: Record<string, any> = {};
  const layer: Record<string, any> = {};
  function Canvas() {}
  function SceneBoundary() {}
  function RoundedBox() {}
  function Portal() {}
  const useThree = () => rootState;
  const useFrame = (fn: (state: unknown) => void, priority = 0) => frames.set(`${current}:${cursor++}`, { fn, priority });
  const require = (name: string) => name === 'react' ? {
    ...react, useLayoutEffect: react.useEffect,
    useSyncExternalStore: (subscribe: (listener: () => void) => () => void, read: () => unknown) => {
      const snapshot = read();
      react.useEffect(() => {
        if (read() !== snapshot) dirty = true;
        return subscribe(() => { dirty = true; });
      }, [subscribe, read]);
      return snapshot;
    },
  } : name === 'react/jsx-runtime' ? { jsx, jsxs: jsx }
    : name === 'three' ? THREE
    : name === '@react-three/fiber' ? { Canvas, useThree, useFrame, createPortal: (children: unknown) => jsx(Portal, { children }) }
    : name === '@react-three/drei' ? { RoundedBox }
    : name.endsWith('presentation-clock.js') ? { wallPresentationClock }
    : name.endsWith('dice-rendering.js') ? { createDicePips, DiceThrowPlayback }
    : name.endsWith('dice-stage-bridge.js') ? { diceStageViewport }
    : name.endsWith('math.js') ? { diceTopRotation }
    : name.endsWith('SceneBoundary.js') ? { SceneBoundary } : {};
  function evaluate(source: string, exports: Record<string, any>) {
    const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    vm.runInNewContext(code, { exports, require, document, window,
      setTimeout: (fn: () => void, ms: number) => { timers.set(++id, { at: now + ms, fn }); return id; },
      clearTimeout: (key: number) => timers.delete(key),
      requestAnimationFrame: (fn: () => void) => { rafs.set(++id, fn); return id; },
      cancelAnimationFrame: (key: number) => rafs.delete(key),
    });
  }
  evaluate(readFileSync('src/client/scene/DiceSpotlight.tsx', 'utf8') + '\nexport {Die as TestDie,DiceFrameGate as TestGate,SpotlightPool as TestPool};', exports);
  if (bridge) evaluate(readFileSync('src/client/scene/BoardDiceLayer.tsx', 'utf8'), layer);
  const clock=new PresentationClock(()=>now),count=options.count??1;
  const props:any={sharedStage:bridge,active:true,beatKey:'roll:1',face:5,faces:count>1?Array.from({length:count},(_,i)=>i+1):undefined,contenders:options.paired?[{racerId:'a',characterId:'coach',name:'A',face:2},{racerId:'b',characterId:'banana',name:'B',face:6}]:undefined,startedAt:0,durationMs:options.paired?3000:count>1?3600:2500,resultReadMs:options.paired?1500:count>1?1800:1000,reducedMotion:!!options.reduced,lowQuality:false,source:'A',onDetail:()=>{},onSettled:(key:string)=>announced.push(key),clock};
  let tree:any,dieTrees:any[]=[],poolTree:any;
  function mount(name:string,fn:(props:any)=>any,p:any){current=name;cursor=0;if(!instances.has(name))instances.set(name,{slots:[],deps:[],cleanup:new Map()});return fn(p);}
  function walk(node:any,predicate:(node:any)=>boolean,out:any[]=[]){if(!node)return out;if(Array.isArray(node)){node.forEach(n=>walk(n,predicate,out));return out;}if(typeof node!=='object')return out;if(predicate(node))out.push(node);walk(node.props?.children,predicate,out);return out;}
  function remove(name: string) {
    instances.get(name)?.cleanup.forEach(fn => fn());
    instances.delete(name);
    for (const key of frames.keys()) if (key.startsWith(`${name}:`)) frames.delete(key);
  }
  function render() {
    let safety = 0;
    do {
      dirty = false;
      tree = mount('root', exports.DiceSpotlight, props);
      const gate = walk(tree, n => n.type === exports.TestGate)[0];
      if (gate) mount('gate', exports.TestGate, gate.props);
      else remove('gate');
      const boundary = bridge && mount('layer', layer.BoardDiceLayer, { bridge });
      const foreground = boundary?.props.children;
      const diceTree = bridge ? foreground && mount('foreground', foreground.type, foreground.props) : tree;
      if (!foreground) remove('foreground');
      const pool = walk(diceTree, n => n.type === exports.TestPool)[0];
      poolTree = pool && mount('pool', pool.type, pool.props);
      if (!pool) remove('pool');
      const oldDiceCount = dieTrees.length;
      dieTrees = walk(diceTree, n => n.type === exports.TestDie).map((node, index) => {
        const result = mount(`die:${index}`, exports.TestDie, node.props);
        result.props.ref.current ??= new THREE.Group();
        return result;
      });
      for (let i = dieTrees.length; i < oldDiceCount; i++) remove(`die:${i}`);
      while (pending.length) pending.shift()!();
      assert.ok(++safety < 15);
    } while (dirty);
    return tree;
  }
  render();
  const tick=(ms:number)=>{now+=ms;for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}if(dirty)render();};
  return {props,announced,clock,render,bridge,paints,slotRect,tree:()=>tree,dieTrees:()=>dieTrees,canvas:()=>walk(tree,n=>n.type===Canvas)[0],boundary:()=>walk(tree,n=>n.type===SceneBoundary)[0],tick,
    pool: () => poolTree, poolStops,
    trayNodes: (type: string) => walk(bridge ? bridge.read()?.children : tree, n => n.type === type),
    hasSlot:()=>walk(tree,node=>node.props?.['data-dice-stage']==='shared').length===1,
    retryRenderer:()=>{
      const fallback = walk(tree, node => node.props?.className === 'dice-renderer-fallback')[0];
      assert.ok(fallback);
      walk(fallback, node => node.type === 'button')[0].props.onClick();
      render();
    },
    depthClears:()=>depthClears,
    rendererState:()=>({viewport:viewport.toArray(),scissor:scissor.toArray(),scissorTest,autoClear:gl.autoClear,exposure:gl.toneMappingExposure,renderTarget,activeCubeFace,activeMipLevel}),
    failForeground:()=>{failForeground=true;},
    frame:(ms=0)=>{
      tick(ms);
      const subscribers=[...frames.values()].sort((a,b)=>a.priority-b.priority);
      subscribers.forEach(({fn})=>fn(rootState));
      if(!subscribers.some(({priority})=>priority>0))gl.render(scene,rootState.camera);
      if(dirty)render();
    },
    raf:()=>{const jobs=[...rafs.values()];rafs.clear();jobs.forEach(fn=>fn());if(dirty)render();},
    unmount:()=>{instances.forEach(state=>state.cleanup.forEach(fn=>fn()));assert.equal(scene.onAfterRender,original);},
    visibility:(hidden:boolean)=>{document.hidden=hidden;pageListeners.get('visibilitychange')?.();},pageshow:()=>windowListeners.get('pageshow')?.(),loseContext:()=>{lost=true;if(bridge){props.sharedUnavailable=true;render();}else listeners.get('webglcontextlost')?.({preventDefault(){}});},now:()=>now,draws:()=>previousDraws};
}

