import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useGLTF } from '@react-three/drei';
import type { RoomView } from '../src/shared/types.js';
import { CHARACTER_IDS } from '../src/shared/characters.js';
import { characterModelUrl } from '../src/client/scene/expansion-models.js';
import { canPreload, upcomingRacers, upcomingTrack, schedulePreload } from '../src/client/racetrack-preload.js';
import { racetrackAssetGroups, racerPreloadUrls, preloadRacetrackGroup } from '../src/client/scene/preload-racetrack-assets.js';
import { createMatchPlan, presetCompetition } from '../src/shared/competition.js';
import { COMMON_ASSETS, environmentUrl, isNaturalMap, mapEnvironmentAssets } from '../src/client/scene/environment/layout.js';
import { FLOODLIGHT_ASSETS, floodlightUrl } from '../src/client/scene/environment/floodlights.js';
import { DISPLAY_URLS, fullCoveragePlacements } from '../src/client/scene/environment/full-coverage.js';
import { mechanismPadUrl } from '../src/client/scene/mechanisms/models.js';
import { TRACKS, type TrackId } from '../src/shared/tracks.js';

const matchPlan = createMatchPlan({ competition: presetCompetition('extended') });
test('draft uses frozen next-round map, never stale previous track or editable settings', () => {
  assert.equal(upcomingTrack({ phase:'draft', round:5, track:'whirly-world', matchPlan }), 'squiggle');
  assert.equal(upcomingTrack({ phase:'draft', round:1, track:'wild', matchPlan }), 'mild');
  assert.equal(upcomingTrack({ phase:'draft', round:1, track:'wild' }), null);
  assert.equal(upcomingTrack({ phase:'selection', round:2, track:'mild' }), null);
  assert.equal(upcomingTrack({ phase:'selection', round:5, track:'wild', matchPlan }), 'wild');
  for (const phase of ['lobby','race','results','finished','paused'] as const) assert.equal(upcomingTrack({ phase, round:5, track:'wild', matchPlan }), null);
  assert.equal(upcomingTrack(null), null);
});
test('only current map assets, exact renderer cache groups, chosen quality and opt-outs', () => {
  for (const track of Object.keys(TRACKS) as TrackId[]) {
    const groups = racetrackAssetGroups(track,false,'?environment=1&mechanisms=1');
    assert.deepEqual(groups.slice(0,3),[COMMON_ASSETS.map(environmentUrl),mapEnvironmentAssets(track).map(environmentUrl),FLOODLIGHT_ASSETS.map(floodlightUrl)]);
    assert.deepEqual(groups[1], (isNaturalMap(track)
      ? [`${track}_base`, `${track}_landscape_reexport_v1`]
      : ['podium', 'scoreboard', 'podium_plinth']).map(environmentUrl));
    assert.equal(groups[3],mechanismPadUrl(false));
    assert.deepEqual(groups.slice(4),[...new Set(fullCoveragePlacements(track).map(p=>p.variant))].map(v=>DISPLAY_URLS[v]));
    assert.equal(racetrackAssetGroups(track,true,'?environment=1&mechanisms=1')[3],mechanismPadUrl(true));
    assert.equal(racetrackAssetGroups(track,false,'?environment=1&mechanisms=0').length,3);
    assert.deepEqual(racetrackAssetGroups(track,false,'?environment=0&mechanisms=1'),[]);
  }
});
test('idle queue yields between requests and cancellation prevents stale map work', () => {
  const queue: {run:()=>void;cancelled:boolean}[] = [], loaded: string[] = [];
  const idle = (run:()=>void) => { const job={run,cancelled:false}; queue.push(job); return ()=>{job.cancelled=true;}; };
  const stop=schedulePreload(['common','old-map','fixtures'],x=>loaded.push(x),idle);
  assert.equal(loaded.length,0);assert.equal(queue.length,1);
  queue[0]!.run();assert.deepEqual(loaded,['common']);assert.equal(queue.length,2);
  stop();queue[1]!.run();assert.deepEqual(loaded,['common']);assert.equal(queue[1]!.cancelled,true);
  schedulePreload(['new-map'],x=>loaded.push(x),idle);queue[2]!.run();assert.deepEqual(loaded,['common','new-map']);
});
test('optional preload error does not block subsequent preparation', () => {
  const queue:(()=>void)[]=[],loaded:string[]=[];
  schedulePreload(['bad','good'],x=>{if(x==='bad')throw Error('network');loaded.push(x);},fn=>{queue.push(fn);return()=>{};});
  queue.shift()!();queue.shift()!();assert.deepEqual(loaded,['good']);
});
test('real Drei preload decodes the compressed map array and reuses it without a second request', async () => {
  let requests=0;
  const originalFetch=globalThis.fetch;
  const files = mapEnvironmentAssets('mild').map(environmentUrl);
  const urls = files.map(path => 'https://preload-test.invalid' + path);
  globalThis.fetch=async input=>{
    requests++;
    const url = input instanceof Request ? input.url : String(input);
    const file = files[urls.indexOf(url)];
    assert.ok(file, url);
    return new Response(new Uint8Array(readFileSync('public' + file)), { headers: { 'Content-Type': 'model/gltf-binary' } });
  };
  // Three's browser progress event is absent from Node, unrelated to cache logic.
  const old=globalThis.ProgressEvent;
  if(!old)globalThis.ProgressEvent=class extends Event { constructor(type:string){super(type);} } as unknown as typeof ProgressEvent;
  try {
    preloadRacetrackGroup(urls);preloadRacetrackGroup([...urls]);
    // Pinned Drei/Fiber useGLTF is a synchronous suspense-cache accessor (also
    // used by ToyCharacter). Read the foreground consumer's exact cache key.
    let loaded:ReturnType<typeof useGLTF>[]|undefined;
    for(let i=0;i<4&&!loaded;i++)try{loaded=useGLTF(urls);}catch(error){if(error&&typeof(error as Promise<unknown>).then==='function')await error;else throw error;}
    assert.ok(loaded);assert.equal(requests,files.length);
    assert.ok(loaded.every(asset => asset.scene.children.length > 0));
    assert.equal(useGLTF([...urls])[0]!.scene,loaded[0]!.scene);
    preloadRacetrackGroup(urls);assert.equal(requests,files.length);
  } finally {useGLTF.clear(urls);if(!old)delete (globalThis as {ProgressEvent?:typeof ProgressEvent}).ProgressEvent;globalThis.fetch=originalFetch;}
});
test('browser scheduling waits for idle time, rechecks visibility, and cancels callbacks', async () => {
  const { browserIdle } = await import('../src/client/racetrack-preload.js');
  const descriptors = ['window','document','setTimeout','clearTimeout'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
  const timers:(()=>void)[]=[],callbacks:((d:{timeRemaining():number})=>void)[]=[],cancelled:number[]=[];
  const doc={hidden:false};let runs=0;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{requestIdleCallback:(cb:(d:{timeRemaining():number})=>void)=>{callbacks.push(cb);return callbacks.length;},cancelIdleCallback:(id:number)=>cancelled.push(id)}});
  Object.defineProperty(globalThis,'document',{configurable:true,value:doc});
  Object.defineProperty(globalThis,'setTimeout',{configurable:true,value:(cb:()=>void)=>{timers.push(cb);return timers.length;}});
  Object.defineProperty(globalThis,'clearTimeout',{configurable:true,value:()=>{}});
  try {
    const stop=browserIdle(()=>runs++);assert.equal(runs,0);
    timers.shift()!();doc.hidden=true;callbacks.shift()!({timeRemaining:()=>50});assert.equal(runs,0);
    doc.hidden=false;timers.shift()!();callbacks.shift()!({timeRemaining:()=>2});assert.equal(runs,0);
    timers.shift()!();callbacks.shift()!({timeRemaining:()=>50});assert.equal(runs,1);stop();
    const stopBefore=browserIdle(()=>runs++);timers.shift()!();stopBefore();callbacks.shift()!({timeRemaining:()=>50});assert.equal(runs,1);assert.ok(cancelled.length);
  } finally {for(const [key,descriptor]of descriptors)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}
});

test('room preparation warms only known racers, never the market, hidden hands or prior race', () => {
  const player = { name: 'A', color: '#fff', connected: true, ready: true, score: 0, used: [] };
  const room: RoomView = {
    code: 'ROOM', version: 1, selfId: 'a', hostId: 'a', maxPlayers: 2, timeoutSeconds: 0, deadline: null,
    phase: 'draft', round: 1, track: 'wild', racers: [], results: [], logs: [], rulesStatus: '',
    draft: { market: CHARACTER_IDS, order: [], batch: 0, cursor: 0 },
    players: [
      { ...player, id: 'a', seat: 0, selected: false, handCount: 0, hand: [], selection: [] },
      { ...player, id: 'b', seat: 1, selected: true, handCount: 8 },
    ],
  };
  assert.deepEqual(upcomingRacers(null), []);
  assert.deepEqual(upcomingRacers(room), []);
  room.players[0]!.hand = ['coach', 'hare'];
  assert.deepEqual(upcomingRacers(room), ['coach', 'hare']);
  room.players[0]!.hand = [...CHARACTER_IDS];
  assert.deepEqual(upcomingRacers(room), []);
  room.phase = 'selection';
  room.round = 2;
  room.players[0]!.selection = ['banana', 'bite-mark'];
  room.results = [{round: 1, placements: [{racerId:'old', playerId:'a', characterId:'hare', rank:1, points:2}]}];
  room.racers = Object.entries({
    old: 'hare', 'b:1:0': 'coach', 'a:1:extra:2': 'blimp', 'a:2:0': 'banana', 'b:2:0': 'hog-knight',
  }).map(([id, characterId]) => ({
    id, playerId: 'a', characterId, position: 0, tripped: false, finished: false, eliminated: false, flags: {},
  }));
  assert.deepEqual(upcomingRacers(room), ['banana', 'hog-knight', 'bite-mark']);
  assert.equal(upcomingTrack(room), null, 'characters can warm without an opt-in map or frozen plan');
  for (const phase of ['lobby', 'race', 'results', 'finished', 'paused'] as const) {
    assert.deepEqual(upcomingRacers({ ...room, phase }), []);
  }
});

test('only unique scalar foreground URLs and the two applicable extra forms are queued', () => {
  for (const low of [false, true]) {
    const ids = ['coach', 'banana', 'bite-mark', 'hog-knight'];
    assert.deepEqual(racerPreloadUrls([...ids, 'coach', 'unknown', 'constructor'], low),
      [...ids, 'bite-mark-were', 'hog-knight-hog'].map(id => characterModelUrl(id, low)));
    assert.deepEqual(racerPreloadUrls(['bite-mark', 'bite-mark-were', 'bite-mark'], low),
      ['bite-mark', 'bite-mark-were'].map(id => characterModelUrl(id, low)));
    assert.deepEqual(racerPreloadUrls(['coach'], low), [characterModelUrl('coach', low)]);
    assert.deepEqual(racerPreloadUrls([], low), []);
  }
});

test('save-data and slow connections inhibit both character and track work', () => {
  assert.ok(canPreload(undefined) && canPreload({effectiveType:'3g'}));
  assert.ok(!canPreload({saveData:true, effectiveType:'4g'}));
  assert.ok(!canPreload({effectiveType:'2g'}) && !canPreload({effectiveType:'slow-2g'}));
});

test('Drei reuses preloaded scalar character keys and loads no unrelated originals', async () => {
  const urls = racerPreloadUrls(['coach', 'hare', 'coach'], true);
  const requests: string[] = [];
  const originalFetch = globalThis.fetch, progress = globalThis.ProgressEvent;
  // Node's Request has no document base for resolving a relative model URL.
  const RequestBase = globalThis.Request;
  globalThis.Request = class extends RequestBase {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(typeof input === 'string' ? new URL(input, 'https://preload-test.invalid') : input, init);
    }
  };
  if (!progress) globalThis.ProgressEvent = class extends Event {} as unknown as typeof ProgressEvent;
  globalThis.fetch = async input => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    requests.push(url.pathname + url.search);
    return new Response(new Uint8Array(readFileSync('public' + url.pathname)));
  };
  try {
    for (const url of urls) preloadRacetrackGroup(url);
    for (const id of ['coach', 'hare']) {
      const url = characterModelUrl(id, true);
      try { useGLTF(url); } catch (pending) {
        if (pending instanceof Promise) await pending;
        else throw pending;
      }
      assert.equal(useGLTF(url).scene.children[0]!.name, 'toy_' + id);
      preloadRacetrackGroup(url);
    }
    assert.deepEqual(requests.sort(), [...urls].sort());
  } finally {
    for (const url of urls) useGLTF.clear(url);
    globalThis.fetch = originalFetch;
    if (!progress) Reflect.deleteProperty(globalThis, 'ProgressEvent');
    globalThis.Request = RequestBase;
  }
});
