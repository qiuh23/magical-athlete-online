import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Socket as ServerSocket } from 'socket.io';
import { readFileSync } from 'node:fs';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LobbyReturnModal } from '../src/client/chrome/ConfirmModals.js';
import { DisconnectNotice, FrozenTime } from '../src/client/Countdown.js';
import { projectUiViewModel } from '../src/client/ui/ui-viewmodel.js';
import { applyGameAction, resolveTasks } from '../src/engine/index.js';
import { timeoutRoomAction } from '../src/engine/runtime.js';
import { createApplication } from '../src/server/index.js';
import { Rooms } from '../src/server/rooms.js';
import { Store } from '../src/server/store.js';
import { immediateRoomAction } from '../src/shared/automation.js';
import { multiplayerQuota } from '../src/shared/backend-protocol.js';
import { CHARACTERS } from '../src/shared/characters.js';
import { createBrowserRoom, projectRoom, reduceRoomAction, setRoomDeadline, syncDisconnect, validateActionEnvelope } from '../src/shared/room-core.js';
import { DISCONNECT_GRACE_MS, RECONNECT_MIN_MS } from '../src/shared/room-lifecycle.js';
import { THIRD_EVENTS } from '../src/shared/special-events.js';
import { TWIST_CARDS } from '../src/shared/twists.js';
import type { GameAction, Room } from '../src/shared/types.js';
import { authenticate, controlledClock, instance, join, modern, namespace, worker, workerAction } from './helpers/relay-platform.js';
import { loadWithViteAssets } from './helpers/vite-assets.js';

const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const view = (r: Room, id = r.hostId) => projectRoom(r,id,{authorityId:r.hostId,authorityOnline:true});
const act = (r: Room, action: GameAction, now: number, id = r.hostId) =>
  reduceRoomAction(r,id,action,{now,rematchSeed:0});
function fixture(timeoutSeconds = 30) {
  return createBrowserRoom({code:'ABC234',createdAt:0,authorityId:'p0',adminHostId:'p0',maxPlayers:3,timeoutSeconds,
    phase:'lobby',members:[0,1,2].map(seat=>({id:'p'+seat,seat,name:'玩家'+seat,connected:true}))},42,0);
}
function draft(r: Room, now: number) {
  r.game.phase='draft';
  r.game.draft={market:['banana','coach','gunk'],order:r.game.players.map(p=>p.id),cursor:1,batch:0};
  setRoomDeadline(r,now);
  return r;
}
function presence(r: Room, connected: boolean, now: number) {
  r.game.players[1]!.connected=connected;
  syncDisconnect(r,now);
}

for (const kind of ['duel-roll','em-cletus-roll']) test(kind+' gives each human a separate deadline and a legal private roll',()=>{
  let r=fixture();
  const g=r.game;
  g.phase='race';g.round=1;g.currentRacerId='r0';
  g.racers=[kind==='duel-roll'?'duelist':'extra-mile-cletus','inchworm','coach'].map((characterId,i)=>({
    id:'r'+i,playerId:'p'+i,characterId,position:i===2?20:i===1&&kind!=='duel-roll'?7:5,
    flags:{},tripped:false,eliminated:false,finished:false,
  }));
  g.baseTurnOrder=g.racers.map(racer=>racer.id);
  g.queue=[{kind:'beginTurn',racerId:'r0'}];resolveTasks(g);
  applyGameAction(g,'p0',{type:'choose',choiceId:g.pending!.id,optionId:'r1'});
  g.flags.testDice=[1,6];setRoomDeadline(r,1000);
  for (const [i,id] of ['p0','p1'].entries()) {
    const due=1000+(i+1)*30_000;
    assert.equal(r.game.pending?.kind,kind);
    assert.equal(r.deadline,due);
    assert.equal(immediateRoomAction(r,due),undefined);
    const next=timeoutRoomAction(r.game)!;
    assert.deepEqual(next,{playerId:id,action:{type:'choose',choiceId:r.game.pending!.id,optionId:'roll'}});
    assert.throws(()=>reduceRoomAction(r,id,next.action,{now:due-1,automatic:true,rematchSeed:0}),/尚未超时/);
    r=reduceRoomAction(r,id,next.action,{now:due,automatic:true,rematchSeed:0});
    if(!i) {
      assert.equal(r.game.pending?.context.firstFace,1);
      assert(!JSON.stringify(view(r,'p1')).includes('firstFace'));
      assert(!view(r).logs.some(e=>e.faces?.length));
    }
  }
  assert.equal(r.game.logs.filter(e=>e.type==='timeout').length,2);
  assert.deepEqual(r.game.logs.find(e=>e.type===(kind==='duel-roll'?'duel-dice':'contest'))?.faces,[1,6]);
});

test('grace and top-up are cumulative per step across pause, transfer, persistence and flapping',()=>{
  assert.equal(DISCONNECT_GRACE_MS,30_000);assert.equal(RECONNECT_MIN_MS,10_000);
  let r=draft(fixture(),0);
  presence(r,false,26_000);
  assert.equal(r.deadline,null);assert.equal(view(r).disconnectProtection?.until,56_000);
  r=act(r,{type:'pause'},32_000);
  assert.equal(r.pause?.remainingMs,4000);assert.equal(view(r).disconnectProtection?.remainingMs,24_000);
  assert.equal(view(r).disconnectProtection?.until,undefined);
  r=act(JSON.parse(JSON.stringify(r)),{type:'transfer',playerId:'p2'},60_000);
  r=act(r,{type:'resume'},90_000);
  assert.equal(view(r).disconnectProtection?.until,114_000);
  presence(r,true,95_000);assert.equal(r.deadline,105_000);
  presence(r,false,102_000);assert.equal(view(r).disconnectProtection?.until,121_000);
  presence(r,true,116_000);assert.equal(r.deadline,119_000);
  presence(r,false,117_000);assert.equal(view(r).disconnectProtection?.until,122_000);
  syncDisconnect(r,123_000);assert.equal(r.deadline,124_000);
  presence(r,true,123_100);presence(r,false,123_200);
  assert.equal(r.deadline,124_000);assert.equal(view(r).disconnectProtection,undefined);
  r=act(r,{type:'draft',characterId:'banana'},123_500,'p1');
  assert.equal(r.disconnect,undefined);assert.equal(r.deadline,153_500);
});

test('selection by another seat does not reset protection and a fresh step gets its own budget',()=>{
  let r=fixture();r.game.phase='selection';
  r.game.players.forEach((p,i)=>p.hand=[['coach','banana','gunk'][i]!]);
  r.game.players[0]!.selection=['coach'];setRoomDeadline(r,0);presence(r,false,5000);
  r=act(r,{type:'select',characterIds:['gunk']},15_000,'p2');
  assert.equal(view(r).disconnectProtection?.until,35_000);
  assert.equal(view(r).disconnectProtection?.frozenMs,25_000);
  assert.equal(view(r).players[2]!.selection,undefined);
});

test('Node tick persists expiry and times out the offline actor even on a late tick',()=>{
  const store=new Store(':memory:');let now=1000;
  try {
    const rooms=new Rooms(store,30,()=>now);
    const host=rooms.create('房主',3).identity,code=host.roomCode,guest=rooms.join(code,'朋友').identity;
    rooms.join(code,'朋友2');
    for(const p of rooms.get(code).game.players)rooms.presence(code,p.id,true);
    draft(rooms.get(code),now);
    now+=25_000;rooms.leave(guest);
    assert.equal(rooms.get(code).deadline,null);
    now+=29_999;assert.deepEqual(rooms.tick(),[]);
    now+=1001;assert.deepEqual(rooms.tick(),[code]);
    assert.equal(store.load()[0]!.deadline,now+4000);
    now+=3999;assert.deepEqual(rooms.tick(),[]);
    now++;assert.deepEqual(rooms.tick(),[code]);
    assert.deepEqual(rooms.get(code).game.players[1]!.hand,['banana']);
    assert.equal(rooms.get(code).game.draft!.cursor,2);
  }finally{store.close();}
});

test('unlimited games require an online host, the same offline actor and a server-selected action',()=>{
  let r=draft(fixture(0),0);presence(r,false,100);
  const resolve={type:'resolveDisconnected'} as const;
  const envelope={actionId:'host',expectedVersion:r.version,action:resolve};
  assert.deepEqual(validateActionEnvelope(envelope).action,resolve);
  assert.throws(()=>validateActionEnvelope({...envelope,action:{...resolve,characterId:'coach'}}),/字段/);
  assert.throws(()=>act(r,resolve,30_099),/掉线/);
  syncDisconnect(r,30_100);
  assert.equal(immediateRoomAction(r,1e9),undefined);assert.equal(r.deadline,null);
  assert.deepEqual(view(r).disconnectIntervention,{playerId:'p1'});
  assert.equal(view(r,'p2').disconnectIntervention,undefined);
  assert.throws(()=>act(r,resolve,30_100,'p2'),/房主/);
  assert.throws(()=>act({...r,timeoutSeconds:30},resolve,30_100),/掉线/);
  const paused=act(r,{type:'pause'},30_200);
  assert.throws(()=>act(paused,resolve,30_201),/暂停/);
  r=act(paused,{type:'resume'},80_000);
  presence(r,true,80_001);assert.throws(()=>act(r,resolve,80_002),/掉线/);
  presence(r,false,80_003);r=act(r,resolve,80_004);
  assert.deepEqual(r.game.players[1]!.hand,['banana']);
  assert.equal(view(r).disconnectIntervention,undefined);assert.throws(()=>act(r,resolve,80_005),/掉线/);
});

for (const timeout of [0,30]) test('DO alarm preserves the offline step across hibernation, timeout='+timeout,()=>controlledClock(async clock=>{
  let env=await modern('multiplayer',undefined,3);
  const guest=await join(env);await join(env);
  const host=await authenticate(env),peer=await authenticate(env,guest.identity);
  const saved=await env.ctx.storage.get<any>('room');
  saved.timeoutSeconds=saved.serverRoom.timeoutSeconds=timeout;
  saved.phase='draft';draft(saved.serverRoom,clock.now);await env.ctx.storage.put('room',saved);
  env={...await instance(env.ctx.storage,env.ctx.sockets),created:env.created};
  clock.now+=25_000;await env.relay.webSocketClose(peer,1000,'offline',true);
  const readState=async()=> (await env.ctx.storage.get<{serverRoom:Room}>('room'))!.serverRoom;
  const until=clock.now+30_000;
  assert.equal((await readState()).disconnect?.until,until);
  clock.now+=6000;host.lastAutoResponseAt=new Date(clock.now);
  await env.relay.alarm();
  assert.equal(env.ctx.storage.alarmAt,until);
  env={...await instance(env.ctx.storage,env.ctx.sockets),created:env.created};
  clock.now=until;host.lastAutoResponseAt=new Date(clock.now);await env.relay.alarm();
  assert.equal((await readState()).game.draft!.cursor,1);
  if(timeout){
    assert.equal(env.ctx.storage.alarmAt,until+5000);
    clock.now+=5000;await env.relay.alarm();
  }else{
    const snapshot=host.sent.findLast(m=>m.type==='snapshot').room;
    assert.equal(snapshot.disconnectIntervention.playerId,guest.identity.playerId);
    const response=await workerAction(env,host,{type:'resolveDisconnected'});
    assert(response.result.ok,response.result.error);
    assert((await workerAction(env,host,{type:'resolveDisconnected'},crypto.randomUUID(),response.envelope)).result.duplicate);
  }
  assert.deepEqual((await readState()).game.players[1]!.hand,['banana']);
}));

test('production capacity, legacy override precedence and lifecycle constants',()=>{
  const cf=Number(JSON.parse(read('wrangler.jsonc')).vars.MULTIPLAYER_ROOM_LIMIT);
  const cn=Number(read('deploy/aliyun.env.example').match(/^MULTIPLAYER_ROOM_LIMIT=(\d+)$/m)?.[1]);
  assert.deepEqual([cf,cn,cf+cn],[15,15,30]);
  assert.equal(multiplayerQuota(true,undefined,'8'),8);
  assert.equal(multiplayerQuota(true,'0','8'),0);
  assert.throws(()=>multiplayerQuota(true,undefined,'16'));
  assert.doesNotMatch(read('src/shared/constants.ts'),/\bROOM_TTL_MS\b/);
});

// Exercise the Express request listener and JSON parser without binding a port.
async function nodePost(app: ReturnType<typeof createApplication>['app'],ip:string,body:string) {
  const socket=new Socket();
  Object.defineProperty(socket,'remoteAddress',{value:ip});
  try {
    const req=new IncomingMessage(socket);
    req.url='/api/rooms';req.method='POST';
    req.headers={'content-type':'application/json','content-length':String(Buffer.byteLength(body))};
    req.push(Buffer.from(body));req.push(null);
    const res=new ServerResponse(req);
    return await new Promise<{status:number;error?:string}>((resolve,reject)=>{
      res.end=((chunk:Buffer|string)=>{
        try{resolve({status:res.statusCode,error:JSON.parse(String(chunk)).error});}catch(e){reject(e);}
        return res;
      }) as typeof res.end;
      app(req,res);
    });
  }finally{socket.destroy();}
}

for(const backend of ['Node','Worker']) test(backend+' limits all creation modes to 20 per rolling minute per IP',()=>controlledClock(async clock=>{
  const ns=await namespace();
  ns.env.DUAL_BACKEND_ENABLED='true';ns.env.MAX_ACTIVE_ROOMS='1';
  const application=backend==='Node'?createApplication(':memory:'):undefined;
  const post=async(ip:string,mode:string)=>{
    const body=JSON.stringify({name:'追风',mode,aiCount:1});
    if(application)return nodePost(application.app,ip,body);
    const response=await worker.default.fetch(new Request('https://game.test/api/browser/rooms',{
      method:'POST',headers:{'CF-Connecting-IP':ip},body,
    }),ns.env);
    return {status:response.status,error:(await response.json()).error};
  };
  try{
    const ip='192.0.2.1';
    assert.equal((await post(ip,'multiplayer')).status,201);
    for(let i=1;i<20;i++)assert.equal((await post(ip,i%2?'practice':'ai')).status,201);
    const rejected={status:429,error:'请求过于频繁，请稍后重试。'};
    assert.deepEqual(await post(ip,'ai'),rejected);
    assert.equal((await post('192.0.2.2','practice')).status,201);
    if(!application) {
      const dir=ns.instances.get('__room_directory__')!;
      assert.equal((await dir.ctx.storage.list({prefix:'capacity:'})).size,1);
      assert.equal((await post('192.0.2.2','multiplayer')).status,409);
    }
    clock.now+=59_999;assert.deepEqual(await post(ip,'practice'),rejected);
    clock.now++;assert.equal((await post(ip,'practice')).status,201);
  }finally{await application?.close();}
}));

test('rendered rules list all cards and support case-insensitive keyword and pack intersection',async()=>{
  const {RulesContent,TwistCatalog,CharacterCatalog,matchingCharacters}=await loadWithViteAssets(()=>import('../src/client/RulesContent.js'));
  const rules=renderToStaticMarkup(createElement(RulesContent,{cnSite:true}));
  for(const text of ['变化卡','角色图鉴','倒数领奖','计时类特殊赛事','季终决战','掉线保护','代为执行默认动作','暂停等待','自动代掷'])assert(rules.includes(text),text);
  assert.doesNotMatch(rules,/聊天|房间交流/);
  assert.equal(Object.keys(THIRD_EVENTS).length,36);
  const twists=renderToStaticMarkup(createElement(TwistCatalog));
  assert.equal(TWIST_CARDS.length,13);
  for(const card of TWIST_CARDS)assert(twists.includes(card.name)&&twists.includes(card.effect),card.id);
  const roster=renderToStaticMarkup(createElement(CharacterCatalog));
  assert.equal(CHARACTERS.length,151);
  assert.equal((roster.match(/data-character=/g)??[]).length,151);
  for(const card of CHARACTERS){
    assert(roster.includes('data-character="'+card.id+'"'),card.id);
    assert(roster.includes(renderToStaticMarkup(createElement('p',null,card.ability))),card.id);
    if(card.adaptation)assert(roster.includes(card.adaptation),card.id);
  }
  assert.deepEqual(['original','second-wind','extra-mile','leaf','wurstii'].map(pack=>matchingCharacters('',pack).length),[36,36,31,18,30]);
  assert.deepEqual(matchingCharacters('  ClEtUs  ','extra-mile').map(x=>x.card.id),['extra-mile-cletus']);
  assert.equal(matchingCharacters('cletus','original').length,0);
  assert(matchingCharacters('绊倒','').length>1);
});

test('return dialog and product contract document actual seat, site and retention semantics',()=>{
  const product=read('PRODUCT.md');
  for(const text of ['151','36','13','15 + 15 = 30','30 分钟','4 小时','10 分钟','续赛投票','零聊天','Global'])assert(product.includes(text),text);
  const modal=renderToStaticMarkup(createElement(LobbyReturnModal,{lobbyURL:'/lobby',busy:false,isComputeHost:false,onClose(){}}));
  for(const text of ['本地身份和座位','房主离线后保留 30 分钟','首次离线起保留 4 小时','单人练习离线后保留 10 分钟','非房主会释放座位','座位保留到房间关闭'])assert(modal.includes(text),text);
});

test('aligned live view exposes grace, frozen seconds and host-only non-modal controls',()=>{
  const r=draft(fixture(0),Date.now());presence(r,false,Date.now());
  const notice=(id:string)=>{
    const room=view(r,id);
    const vm=projectUiViewModel({room,presentation:{displayRoom:room,playing:false,paused:false},connection:'online',
      connectionError:'',identity:null,code:r.code,busy:false,turnBaseline:room,canCloseRoom:true});
    return renderToStaticMarkup(createElement(DisconnectNotice,{status:vm.turnAuthority.disconnect,act(){},busy:false}));
  };
  assert.match(notice('p2'),/掉线保护.*30 秒/);
  assert.match(renderToStaticMarkup(createElement(FrozenTime,{ms:4100})),/操作剩余 5 秒/);
  syncDisconnect(r,Date.now()+30_000);
  assert.match(notice('p0'),/代为执行默认动作.*暂停等待/);
  assert.equal(notice('p2'),'');
});

test('CN Socket.IO handlers reject publication, expose no history and validate host interventions in process',async()=>{
  const previous=process.env.SITE_EDITION;
  process.env.SITE_EDITION='cn';
  let app: ReturnType<typeof createApplication>;
  try { app=createApplication(':memory:'); }
  finally { if(previous===undefined)delete process.env.SITE_EDITION;else process.env.SITE_EDITION=previous; }
  try {
    const host=app.rooms.create('追风',3,0).identity;
    const guest=app.rooms.join(host.roomCode,'接力').identity;
    app.rooms.join(host.roomCode,'冲线');
    // Substitute an authenticated transport, retaining the real server event handlers.
    const transport=Object.assign(new EventEmitter(),{id:'test',data:{identity:host}});
    for(const handler of app.io.sockets.listeners('connection'))handler(transport as unknown as ServerSocket);
    const send=(event:string,input:unknown)=>new Promise<{ok:boolean;messages?:unknown[]}>((resolve,reject)=>{
      if(!transport.emit(event,input,resolve))reject(Error('Missing server handler for '+event));
    });
    for(const event of ['chat-send','phrase-send','emoji-send','reaction','player-message']) {
      assert.equal((await send(event,{clientMessageId:'test',text:'hidden'})).ok,false);
    }
    assert.deepEqual((await send('chat-sync',{afterId:0})).messages,[]);
    const r=draft(app.rooms.get(host.roomCode),Date.now()-31_000);
    assert.equal(r.disconnect?.playerId,guest.playerId);
    app.rooms.tick();
    const version=app.rooms.get(host.roomCode).version;
    const action=(fields:object)=>send('action',{expectedVersion:version,actionId:crypto.randomUUID(),action:{type:'resolveDisconnected',...fields}});
    assert.equal((await action({optionId:'coach'})).ok,false);
    assert.equal((await action({})).ok,true);
    assert.equal((await action({})).ok,false);
    assert.deepEqual(app.rooms.get(host.roomCode).game.players[1]!.hand,['banana']);
  }finally{await app.close();}
});

test('Worker lobby leave releases the original creator’s seat after transferring ownership',async()=>{
  const env=await modern();
  const guest=await join(env);
  const host=await authenticate(env);
  await authenticate(env,guest.identity);
  const transfer=await workerAction(env,host,{type:'transfer',playerId:guest.identity.playerId});
  assert(transfer.result.ok,transfer.result.error);
  const leave=await env.relay.fetch(new Request('https://room.internal/leave/ABC234',{
    method:'POST',body:JSON.stringify(env.created.identity)
  }));
  assert.equal(leave.status,200);
  assert.equal((await leave.json() as {retainIdentity:boolean}).retainIdentity,false);
  const replacement=await join(env);
  assert.equal(replacement.room.players.length,2);
  assert.equal(replacement.room.hostId,guest.identity.playerId);
  assert(!replacement.room.players.some(p=>p.id===env.created.identity.playerId));
});
