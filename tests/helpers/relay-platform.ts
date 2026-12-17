import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { ActionEnvelope, RoomView } from '../../src/shared/types.js';
import type { RelayJoinReply } from '../../src/shared/relay.js';
import { legacyRoomConfig } from '../../src/shared/room-config.js';

// Exercise the real relay handlers. Only the platform base class, persistent
// storage, and socket transport are substituted; rule/network logic is not.
const platformUrl='data:text/javascript,'+encodeURIComponent('export class DurableObject { constructor(ctx, env) { this.ctx=ctx; this.env=env; } }');
registerHooks({ resolve(specifier,context,nextResolve) {
  return specifier==='cloudflare:workers' ? {url:platformUrl,shortCircuit:true} : nextResolve(specifier,context);
} });
const workerPath=new URL('../../src/worker/index.ts',import.meta.url).href;
const worker=await import(workerPath);
(globalThis as Record<string,unknown>).WebSocketRequestResponsePair=class { constructor(readonly request:string,readonly response:string){} };

class Socket {
  readyState=1; attachment:unknown; sent:any[]=[]; closeCode?:number;lastAutoResponseAt:Date|null=null;
  serializeAttachment(value:unknown){this.attachment=structuredClone(value);}
  deserializeAttachment(){return structuredClone(this.attachment);}
  send(value:string){if(this.readyState!==1)throw Error('socket closed');this.sent.push(JSON.parse(value));}
  close(code:number){this.closeCode=code;this.readyState=3;}
  clear(){this.sent=[];}
}
(globalThis as Record<string,unknown>).WebSocketPair=class {0=new Socket();1=new Socket();};
class Storage {
  values=new Map<string,unknown>();alarmAt:number|null=null;failPut?:string;failAlarm=false;
  async get<T>(key:string):Promise<T|undefined>{return structuredClone(this.values.get(key)) as T|undefined;}
  async list<T>(options:{prefix:string;limit?:number;startAfter?:string}){return new Map([...this.values.entries()].filter(([key])=>key.startsWith(options.prefix)&&(!options.startAfter||key>options.startAfter)).sort(([a],[b])=>a.localeCompare(b)).slice(0,options.limit??1000).map(([key,value])=>[key,structuredClone(value) as T]));}
  async put(key:string,value:unknown){if(this.failPut===key){this.failPut=undefined;throw Error('simulated storage write failure');}this.values.set(key,structuredClone(value));}
  async delete(keys:string|string[]){let removed=0;for(const key of Array.isArray(keys)?keys:[keys])if(this.values.delete(key))removed++;return removed;}
  async getAlarm(){return this.alarmAt;}
  async setAlarm(at:number){if(at>Date.UTC(2189,11,31))throw TypeError('This API does not support dates after 2189');if(this.failAlarm){this.failAlarm=false;throw Error('simulated alarm write failure');}this.alarmAt=at;}
  async deleteAlarm(){this.alarmAt=null;}
  async deleteAll(){this.values.clear();this.alarmAt=null;}
  async transaction<T>(callback:(tx:Storage)=>Promise<T>):Promise<T>{
    const before=structuredClone(this.values),alarm=this.alarmAt;
    try{return await callback(this);}catch(error){this.values=before;this.alarmAt=alarm;throw error;}
  }
}
class Context {
  sockets:Socket[]=[];pending:Promise<unknown>[]=[];autoResponse:unknown;
  constructor(readonly storage=new Storage()){}
  blockConcurrencyWhile(callback:()=>Promise<unknown>){const pending=callback();this.pending.push(pending);return pending;}
  getWebSockets(){return this.sockets;}
  acceptWebSocket(socket:Socket){this.sockets.push(socket);}
  setWebSocketAutoResponse(value:unknown){this.autoResponse=value;}
  getWebSocketAutoResponseTimestamp(socket:Socket){return socket.lastAutoResponseAt;}
  async ready(){await Promise.all(this.pending);}
}
async function instance(storage=new Storage(),sockets:Socket[]=[],edition="global"){const ctx=new Context(storage);ctx.sockets=sockets;const relay=new worker.RoomRelay(ctx,{SECURITY_TEST_NO_LEDGER:true,SITE_EDITION:edition});await ctx.ready();return {ctx,relay};}
async function create(maxPlayers=8){
  const env=await instance();const response=await env.relay.fetch(new Request('https://room.internal/create/ABC234',{method:'POST',body:JSON.stringify({name:'同名',maxPlayers,timeoutSeconds:120})}));
  assert.equal(response.status,201);return {...env,created:await response.json() as RelayJoinReply};
}
function connect(ctx:Context,acceptedAt=Date.now()){
  const socket=new Socket();socket.serializeAttachment({connectionId:crypto.randomUUID(),acceptedAt,windowAt:Date.now(),count:0});ctx.acceptWebSocket(socket);return socket;
}
async function authenticate(env:Awaited<ReturnType<typeof create>>,identity=env.created.identity,authority=false){
  const socket=connect(env.ctx);await env.relay.webSocketMessage(socket,JSON.stringify({type:'auth',identity,authority}));return socket;
}
async function workerAction(env:Awaited<ReturnType<typeof create>>,socket:Socket,action:import('../../src/shared/types.js').GameAction,requestId:string=crypto.randomUUID(),envelope?:ActionEnvelope){
  await env.relay.webSocketMessage(socket,JSON.stringify({type:'sync',requestId:'get-current'}));
  const current=socket.sent.filter(message=>message.type==='snapshot').at(-1)?.room as RoomView;
  const request=envelope??{actionId:crypto.randomUUID(),expectedVersion:current.version,action};
  await env.relay.webSocketMessage(socket,JSON.stringify({type:'action',requestId,envelope:request}));
  return {envelope:request,result:socket.sent.findLast(message=>message.type==='ack'&&message.requestId===requestId)?.result};
}

async function join(env:Awaited<ReturnType<typeof create>>){
  const response=await env.relay.fetch(new Request('https://room.internal/join/ABC234',{method:'POST',body:JSON.stringify({name:'同名'})}));
  assert.equal(response.status,201);return await response.json() as RelayJoinReply;
}

async function namespace(){
  const instances=new Map<string,{ctx:Context;relay:any}>(),hooks:{before?:(code:string,request:Request)=>Promise<void>;after?:(code:string,request:Request,response:Response)=>Promise<void>}={};
  const env:any={SITE_EDITION:'global',ASSETS:{fetch:()=>Response.json({siteEdition:'global'})},ROOMS:{idFromName:(code:string)=>code,get:(code:string)=>({fetch:async(input:string|Request,init?:RequestInit)=>{
    const request=new Request(input,init);await hooks.before?.(code,request);
    let instance=instances.get(code);if(!instance){const ctx=new Context(),relay=new worker.RoomRelay(ctx,env);instance={ctx,relay};instances.set(code,instance);await ctx.ready();}
    const response=await instance.relay.fetch(request);await hooks.after?.(code,request,response);return response;
  }})}};
  return {env,instances,hooks};
}

async function controlledClock(work:(clock:{now:number})=>Promise<void>){
  const original=Date.now,clock={now:original()};Date.now=()=>clock.now;
  try{await work(clock);}finally{Date.now=original;}
}

async function modern(mode:'multiplayer'|'practice'|'ai'='multiplayer',config=legacyRoomConfig(),maxPlayers=2){
  const env=await instance();
  const response=await env.relay.fetch(new Request('https://room.internal/create/ABC234',{method:'POST',body:JSON.stringify({name:'服务端房主',mode,aiCount:1,maxPlayers:mode==='practice'?1:maxPlayers,timeoutSeconds:0,config,authorityMode:'worker'})}));
  assert.equal(response.status,201);return {...env,created:await response.json() as RelayJoinReply};
}

export { worker, Context, Socket, Storage, instance, create, connect, authenticate, workerAction, join, namespace, controlledClock, modern };
