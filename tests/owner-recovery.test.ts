import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkOwnedRoom, forgetClosedRoom, leaveRoom, ownedRoomCandidates, ownedRoomSnapshots, readClosedRoom, readIdentity, readRouteIdentity, rememberOwnedRoom, saveIdentity, wireIdentity } from '../src/client/network.js';
import { applyOwnedRoomProbeResults, hasUnverifiedOwnedRooms, seedOwnedRoomEntries } from '../src/client/owned-room-state.js';
import {loadBackends} from '../src/client/backends.js';
import type { Identity, RoomView } from '../src/shared/types.js';

class MemoryStorage implements Storage {
  private values = new Map<string,string>();
  get length(){return this.values.size;}
  clear(){this.values.clear();}
  key(index:number){return [...this.values.keys()][index]??null;}
  getItem(key:string){return this.values.get(key)??null;}
  removeItem(key:string){this.values.delete(key);}
  setItem(key:string,value:string){this.values.set(key,String(value));}
}
const owner:Identity={backendId:'cloudflare',roomCode:'ABC234',playerId:'owner',token:'owner-secret',role:'player'};
const view=(overrides:Partial<RoomView>={}):Pick<RoomView,'code'|'hostId'|'ownerId'|'mode'|'phase'|'createdAt'|'hostLeftAt'|'expiresAt'|'closedAt'>=>({code:owner.roomCode,hostId:'owner',ownerId:'owner',mode:'multiplayer',phase:'race',createdAt:1000,...overrides});
const savedFetch=globalThis.fetch,previousLocal=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),previousSession=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
beforeEach(async()=>{Object.defineProperty(globalThis,'localStorage',{configurable:true,value:new MemoryStorage()});Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:new MemoryStorage()});globalThis.fetch=async()=>new Response(JSON.stringify({siteEdition:'global',backends:[{id:'cloudflare',origin:'',transport:'socketio',enabled:true}]}));await loadBackends(true);});
afterEach(()=>{globalThis.fetch=savedFetch;if(previousLocal)Object.defineProperty(globalThis,'localStorage',previousLocal);else delete (globalThis as any).localStorage;if(previousSession)Object.defineProperty(globalThis,'sessionStorage',previousSession);else delete (globalThis as any).sessionStorage;});
function status(reply:Record<string,unknown>,code=200){globalThis.fetch=async()=>new Response(JSON.stringify(reply),{status:code,headers:{'Content-Type':'application/json'}});}

test('owner recovery metadata contains no token and route refresh keeps the player despite another spectator tab',()=>{
  saveIdentity(owner);rememberOwnedRoom(view(),owner,true);
  assert(!localStorage.getItem('magical-athlete:owned-rooms:v1')!.includes(owner.token));
  const route=sessionStorage.getItem('magical-athlete:route-identity:v1')!;assert(!route.includes(owner.token));
  // Another tab changes only shared localStorage; this tab retains its route role.
  const spectator:Identity={...owner,playerId:'viewer',token:'viewer-secret',role:'spectator'};
  localStorage.setItem(`magical-athlete:identity:cloudflare:${owner.roomCode}:spectator`,JSON.stringify(spectator));localStorage.setItem(`magical-athlete:identity:cloudflare:${owner.roomCode}`,JSON.stringify(spectator));
  assert.deepEqual(readRouteIdentity(owner.roomCode),owner);assert.deepEqual(ownedRoomCandidates(),[owner]);
  sessionStorage.clear();assert.deepEqual(readRouteIdentity(owner.roomCode),owner,'a fresh tab falls back to its retained owner identity');
});

test('legacy credentials can discover an owned practice room without the public directory or a presence connection',async()=>{
  localStorage.setItem(`magical-athlete:identity:${owner.roomCode}`,JSON.stringify(wireIdentity(owner)));let checkedUrl='',checkedBody='';
  globalThis.fetch=async(input,options)=>{checkedUrl=String(input);checkedBody=String(options?.body);return new Response(JSON.stringify({ok:true,ownerId:owner.playerId,mode:'practice',phase:'selection',createdAt:1000,hostLeftAt:5000,expiresAt:1805000}),{status:200});};
  const recovered=await checkOwnedRoom(ownedRoomCandidates()[0]!);assert.equal(recovered?.mode,'practice');assert.equal(recovered?.hostLeftAt,5000);assert(checkedUrl.endsWith('/ABC234/resume-status'));assert.deepEqual(JSON.parse(checkedBody),wireIdentity(owner));
});

test('server liveness overrides an old local expiry when another owner tab remains online',async()=>{
  saveIdentity(owner);rememberOwnedRoom(view({hostLeftAt:1,expiresAt:2}),owner);
  status({ok:true,ownerId:owner.playerId,mode:'multiplayer',phase:'race',createdAt:1000,expiresAt:Number.MAX_SAFE_INTEGER});
  const recovered=await checkOwnedRoom(owner);assert(recovered);assert.equal(recovered.hostLeftAt,undefined);assert.equal(recovered.expiresAt,undefined);assert.deepEqual(readIdentity(owner.roomCode,'player'),owner);
});

test('closed or expired authority status removes the return entry and all obsolete room credentials',async()=>{
  for(const code of [404,410]){
    saveIdentity(owner);rememberOwnedRoom(view(),owner);status({error:'房间已关闭'},code);assert.equal(await checkOwnedRoom(owner),null);assert.deepEqual(ownedRoomCandidates(),[]);assert.equal(readIdentity(owner.roomCode),null);
  }
});

test('HTML 404 and 410 responses leave the saved credential and owned-room candidate intact', async () => {
  saveIdentity(owner);
  rememberOwnedRoom(view(), owner);
  const before = ownedRoomSnapshots();
  assert.equal(before.length, 1);
  for (const status of [404, 410]) {
    globalThis.fetch = async () => new Response(`<html>${status}</html>`, { status, headers: { 'content-type': 'text/html' } });
    await assert.rejects(checkOwnedRoom(owner), /暂时无法确认原房间，请稍后重试。/);
    assert.deepEqual(readIdentity(owner.roomCode, 'player'), owner);
    assert.deepEqual(ownedRoomSnapshots(), before);
    assert.equal(readClosedRoom(owner.roomCode), null);
  }
});

test('a delayed authority rejection for an old token preserves a replacement saved while it was in flight', async () => {
  const replies = [
    { status: 401, body: { error: '身份失效' } },
    { status: 410, body: { ok: false } },
    { status: 200, body: { ok: true, ownerId: 'new-owner', createdAt: 1000, phase: 'race', mode: 'multiplayer' } },
  ];
  for (const { status, body } of replies) {
    saveIdentity(owner);
    rememberOwnedRoom(view(), owner);
    let notifyStarted!: () => void;
    let respond!: (response: Response) => void;
    const started = new Promise<void>(resolve => { notifyStarted = resolve; });
    const receipt = new Promise<Response>(resolve => { respond = resolve; });
    globalThis.fetch = async () => { notifyStarted(); return receipt; };
    const pending = checkOwnedRoom(owner);
    await started;

    const replacement = { ...owner, token: 'replacement-token' };
    saveIdentity(replacement);
    const before = ownedRoomSnapshots();
    respond(Response.json(body, { status }));
    assert.equal(await pending, null);
    assert.deepEqual(readIdentity(owner.roomCode, 'player'), replacement);
    assert.deepEqual(ownedRoomSnapshots(), before);
    assert.equal(readClosedRoom(owner.roomCode), null);
  }
});

test('a changed owner removes only the owner entry and preserves valid guest credentials',async()=>{
  saveIdentity(owner);rememberOwnedRoom(view(),owner);status({ok:true,ownerId:'new-owner',mode:'multiplayer',phase:'lobby',createdAt:1000});
  assert.equal(await checkOwnedRoom(owner),null);assert.equal(localStorage.getItem('magical-athlete:owned-rooms:v1'),'[]');assert.deepEqual(readIdentity(owner.roomCode,'player'),owner);
});

test('a fresh recovery probe rediscovers ownership transferred back to the same saved player', async () => {
  saveIdentity(owner);
  rememberOwnedRoom(view(), owner);
  let entries = seedOwnedRoomEntries(ownedRoomSnapshots(), []);
  const key = entries[0]!.key;
  const live = { ok: true, ownerId: owner.playerId, mode: 'multiplayer', phase: 'lobby', createdAt: 1000 };
  status({ ...live, ownerId: 'new-owner' });
  assert.equal(await checkOwnedRoom(entries[0]!.identity), null);
  entries = applyOwnedRoomProbeResults(entries, [{ key, outcome: 'removed' }]);
  assert.deepEqual(entries, []);
  assert.deepEqual(readIdentity(owner.roomCode, 'player'), owner);

  entries = seedOwnedRoomEntries(ownedRoomSnapshots(), entries);
  assert.deepEqual(entries.map(entry => [entry.key, entry.status, entry.room]), [[key, 'checking', undefined]]);
  status(live);
  const returned = await checkOwnedRoom(entries[0]!.identity);
  assert.ok(returned);
  entries = applyOwnedRoomProbeResults(entries, [{ key, outcome: 'verified', room: returned }]);
  assert.equal(entries[0]?.status, 'verified');
  assert.deepEqual(entries[0]?.identity, owner);
});

test('network failure keeps recovery credentials, and a real closure notification clears recovery metadata',async()=>{
  saveIdentity(owner);rememberOwnedRoom(view(),owner);globalThis.fetch=async()=>{throw Error('offline');};
  await assert.rejects(checkOwnedRoom(owner),/offline/);assert.deepEqual(readIdentity(owner.roomCode,'player'),owner);assert.deepEqual(ownedRoomCandidates(),[owner]);
  forgetClosedRoom(owner.roomCode);assert.equal(readIdentity(owner.roomCode),null);assert.equal(localStorage.getItem('magical-athlete:owned-rooms:v1'),'[]');assert.equal(readClosedRoom(owner.roomCode),'closed');assert(!localStorage.getItem('magical-athlete:closed-rooms:v1')!.includes(owner.token));
});

test('an invalid credential does not claim the room is closed',async()=>{
  saveIdentity(owner);rememberOwnedRoom(view(),owner);status({error:'身份失效'},401);
  assert.equal(await checkOwnedRoom(owner),null);assert.equal(readIdentity(owner.roomCode),null);assert.equal(readClosedRoom(owner.roomCode),null);
});

test('a verified live authority response clears a previous non-secret closure marker',async()=>{
  saveIdentity(owner);forgetClosedRoom(owner.roomCode);saveIdentity(owner);
  status({ok:true,ownerId:owner.playerId,mode:'multiplayer',phase:'lobby',createdAt:1000});
  assert(await checkOwnedRoom(owner));assert.equal(readClosedRoom(owner.roomCode),null);assert.deepEqual(ownedRoomCandidates(),[owner]);
});

test('foreign-site recovery and leave never send credentials to the page origin',async()=>{
  let requests=0;globalThis.fetch=async()=>{requests++;throw Error('credentials must not be sent');};
  const identity:Identity={...owner,backendId:'aliyun'};
  await assert.rejects(checkOwnedRoom(identity),/此邀请不属于当前站点/);await assert.rejects(leaveRoom(identity),/此邀请不属于当前站点/);assert.equal(requests,0);
});

test('saved and legacy local candidates stay visible when every probe fails', async () => {
  const legacy = { ...owner, roomCode: 'DEF567', token: 'legacy-owner-token' };
  saveIdentity(owner);
  saveIdentity(legacy);
  rememberOwnedRoom(view(), owner, true);
  const candidates = ownedRoomSnapshots();
  const seeded = seedOwnedRoomEntries(candidates, []);
  assert.deepEqual(seeded.map(entry => [entry.key, entry.status, !!entry.room]), [
    ['C-ABC234', 'checking', true], ['C-DEF567', 'checking', false],
  ]);
  const failed = applyOwnedRoomProbeResults(seeded, [
    { key: seeded[0]!.key, outcome: 'failed', error: 'offline' },
    { key: seeded[1]!.key, outcome: 'failed', error: 'timeout' },
  ]);
  assert.deepEqual(failed.map(entry => [entry.key, entry.status, entry.error]), [
    ['C-ABC234', 'unverified', 'offline'], ['C-DEF567', 'unverified', 'timeout'],
  ]);
  assert.equal(hasUnverifiedOwnedRooms(failed), true);
  assert.equal(failed[0]?.lastVisitedAt, seeded[0]?.lastVisitedAt);
  assert.deepEqual(seedOwnedRoomEntries(candidates, failed), failed);

  status({ ok: true, ownerId: owner.playerId, mode: 'multiplayer', phase: 'race', createdAt: 1000 });
  const room = await checkOwnedRoom(owner);
  assert.ok(room);
  const verified = applyOwnedRoomProbeResults(failed, [{ key: failed[0]!.key, outcome: 'verified', room }]);
  assert.equal(verified[0]?.status, 'verified');
  assert.equal(verified[0]?.error, undefined);
  assert.equal(seedOwnedRoomEntries(ownedRoomSnapshots(), verified)[0]?.status, 'verified');
  const remaining = applyOwnedRoomProbeResults(verified, [{ key: failed[1]!.key, outcome: 'removed' }]);
  assert.deepEqual(remaining.map(entry => entry.key), ['C-ABC234']);
  assert.equal(hasUnverifiedOwnedRooms(remaining), false);
});

test('a delayed verified response after local room closure does not erase the closure marker or revive the owner entry', async () => {
  saveIdentity(owner);
  rememberOwnedRoom(view(), owner, true);
  let resolveFetch!: (response: Response) => void;
  let fetchStarted!: () => void;
  const started = new Promise<void>(resolve => { fetchStarted = resolve; });
  globalThis.fetch = () => {
    fetchStarted();
    return new Promise<Response>(resolve => { resolveFetch = resolve; });
  };
  const pending = checkOwnedRoom(owner);
  await started;
  forgetClosedRoom(owner.roomCode);
  assert.equal(readClosedRoom(owner.roomCode), 'closed');
  resolveFetch(new Response(JSON.stringify({ ok: true, ownerId: owner.playerId, mode: 'multiplayer', phase: 'race', createdAt: 1000 }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  assert.equal(await pending, null);
  assert.equal(readClosedRoom(owner.roomCode), 'closed');
  assert.equal(readIdentity(owner.roomCode, 'player'), null);
  assert.deepEqual(ownedRoomCandidates(), []);
});
