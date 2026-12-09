import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { connectivityInfo } from '../src/shared/backend-protocol.js';
import { CREATION_RECEIPT_TTL_MS } from '../src/shared/constants.js';

const platformUrl='data:text/javascript,'+encodeURIComponent('export class DurableObject { constructor(ctx,env){this.ctx=ctx;this.env=env;} }');
registerHooks({resolve(specifier,context,nextResolve){return specifier==='cloudflare:workers'?{url:platformUrl,shortCircuit:true}:nextResolve(specifier,context);}});
const worker=await import(new URL('../src/worker/index.ts',import.meta.url).href);
(globalThis as any).WebSocketRequestResponsePair=class {};
class Storage {
  values=new Map<string,unknown>();
  alarmAt:number|null=null;
  async get<T>(key:string){return structuredClone(this.values.get(key)) as T|undefined;}
  async put(key:string,value:unknown){this.values.set(key,structuredClone(value));}
  async delete(key:string){return this.values.delete(key);}
  async list<T>({prefix,startAfter='',limit=1000}:{prefix:string;startAfter?:string;limit?:number}){return new Map([...this.values].filter(([key])=>key.startsWith(prefix)&&key>startAfter).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit).map(([key,value])=>[key,structuredClone(value) as T]));}
  async getAlarm(){return this.alarmAt;}
  async setAlarm(at:number){this.alarmAt=at;}
  async transaction<T>(callback:(storage:Storage)=>Promise<T>){const before=structuredClone(this.values);try{return await callback(this);}catch(error){this.values=before;throw error;}}
}

test('Worker same-site connectivity and preflight do not touch the room namespace',async()=>{
  let accesses=0;const env={SITE_EDITION:'global',PUBLIC_ORIGINS:'https://example.workers.dev',ROOMS:{get(){accesses++;throw Error('Probe must not allocate a room');}},ASSETS:{fetch:()=>Response.json({siteEdition:'global'})}};
  const request=(path:string,options:RequestInit={})=>worker.default.fetch(new Request('https://example.workers.dev'+path,{headers:{Origin:'https://example.workers.dev'},...options}),env);
  const probe=await request('/api/connectivity');assert.deepEqual(await probe.json(),{...connectivityInfo('cloudflare'),siteEdition:'global'});assert.equal(probe.headers.get('Access-Control-Allow-Origin'),'https://example.workers.dev');
  const preflight=await request('/api/browser/rooms',{method:'OPTIONS'});assert.equal(preflight.status,204);assert.match(preflight.headers.get('Access-Control-Allow-Methods')??'',/POST/);
  assert.equal((await request('/api/connectivity',{headers:{Origin:'https://evil.example'}})).status,403);
  assert.equal((await request('/api/connectivity/ws')).status,426);assert.equal(accesses,0);
});

test('Worker permanently redirects legacy /lobby paths to the standalone global lobby while preserving query parameters',async()=>{
  const wrangler=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
  assert.ok(wrangler.assets?.run_worker_first?.includes('/lobby')&&wrangler.assets?.run_worker_first?.includes('/lobby/*'),'wrangler.jsonc must route /lobby and /lobby/* through the Worker first');
  let assetCalls=0;
  const env={SITE_EDITION:'global',PUBLIC_ORIGINS:'https://magical-athlete.qiuh23.workers.dev',ROOMS:{get(){throw Error('Redirect must not touch DO');}},ASSETS:{fetch(req:Request){if(new URL(req.url).pathname==='/site-edition.json')return Response.json({siteEdition:'global'});assetCalls++;return new Response('should not reach assets',{status:500});}}};
  for(const [path,expected] of [
    ['/lobby','https://game-lobby.qiuh23.workers.dev/'],
    ['/lobby/','https://game-lobby.qiuh23.workers.dev/'],
    ['/lobby?game=athlete&room=C-ABC234&watch=1','https://game-lobby.qiuh23.workers.dev/?game=athlete&room=C-ABC234&watch=1'],
    ['/lobby/?game=wizard&room=C-ABCD2345','https://game-lobby.qiuh23.workers.dev/?game=wizard&room=C-ABCD2345'],
    ['/lobby/index.html?game=catan&room=C-ABC234','https://game-lobby.qiuh23.workers.dev/?game=catan&room=C-ABC234'],
  ]){
    const response=await worker.default.fetch(new Request('https://magical-athlete.qiuh23.workers.dev'+path),env);
    assert.equal(response.status,308,path);
    assert.equal(response.headers.get('Location'),expected,path);
    assert.equal(response.headers.get('Cache-Control'),'no-store',path);
    assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff',path);
    assert.equal(response.headers.get('Referrer-Policy'),'no-referrer',path);
  }
  assert.equal(assetCalls,0);
});

test('the global Worker rejects mainland, legacy HTTP and preview Origins',async()=>{
  const {deploymentSettings,workerVariables}=await import(new URL('../scripts/deploy/ci-release.mjs',import.meta.url).href);
  let accesses=0;
  const env={...workerVariables(deploymentSettings('production')),ROOMS:{get(){accesses++;throw Error('Origin probe must not allocate rooms');}},ASSETS:{fetch:()=>Response.json({siteEdition:'global'})}};
  for(const origin of ['https://magical-athlete.qiuh23.workers.dev']) {
    const response=await worker.default.fetch(new Request('https://magical-athlete.qiuh23.workers.dev/api/connectivity',{headers:{Origin:origin}}),env);
    assert.equal(response.status,200);assert.equal(response.headers.get('Access-Control-Allow-Origin'),origin);
    const upgrade=await worker.default.fetch(new Request('https://magical-athlete.qiuh23.workers.dev/api/connectivity/ws',{headers:{Origin:origin}}),env);
    assert.equal(upgrade.status,426,'approved Origin reaches the WebSocket protocol guard');
  }
  for(const origin of ['https://athlete.magical-athlete-online.cn','http://115.29.188.62','http://magical-athlete-online.cn','http://115.29.188.62:8080','https://magical-athlete-preview.qiuh23.workers.dev','https://athlete.magical-athlete-online.cn.evil.test','https://wizard.magical-athlete-online.cn','https://magical-athlete-online.cn','https://evil.test']) {
    const response=await worker.default.fetch(new Request('https://magical-athlete.qiuh23.workers.dev/api/connectivity',{headers:{Origin:origin}}),env);
    assert.equal(response.status,403);
  }
  assert.equal(accesses,0);
});

test('Worker dual quota is durable, idempotent and excludes solo reservations',async()=>{
  const storage=new Storage(),pending:Promise<unknown>[]=[];
  const ctx={storage,blockConcurrencyWhile(callback:()=>Promise<unknown>){const promise=callback();pending.push(promise);return promise;},setWebSocketAutoResponse(){}};
  const relay=new worker.RoomRelay(ctx,{DUAL_BACKEND_ENABLED:'true',SECURITY_TEST_NO_LEDGER:true});await Promise.all(pending);
  const reserve=(requestId:string,mode='multiplayer')=>relay.fetch(new Request('https://room.internal/directory/reserve',{method:'POST',body:JSON.stringify({requestId,request:'same settings',mode})}));
  const requestId=crypto.randomUUID(),first=await (await reserve(requestId)).json();
  assert.deepEqual(await (await reserve(requestId)).json(),first);
  for(let index=1;index<15;index++)assert.equal((await reserve(crypto.randomUUID())).status,200);
  assert.equal((await reserve(crypto.randomUUID())).status,409);
  assert.equal((await reserve(crypto.randomUUID(),'practice')).status,200);assert.equal((await reserve(crypto.randomUUID(),'ai')).status,200);
  assert.equal((await storage.list({prefix:'capacity:'})).size,15);
  const list=await relay.fetch(new Request('https://room.internal/directory/list'));const result=await list.json();assert.deepEqual(result.capacity,{used:15,limit:15});
});

test('directory alarms expire completed receipts across pages and keep valid retry credentials',async t=>{
  let now=Date.UTC(2026,11,2);
  t.mock.method(Date,'now',()=>now);
  const storage=new Storage(),pending:Promise<unknown>[]=[];
  const ctx={storage,blockConcurrencyWhile(callback:()=>Promise<unknown>){const promise=callback();pending.push(promise);return promise;},setWebSocketAutoResponse(){}};
  const relay=new worker.RoomRelay(ctx,{SECURITY_TEST_NO_LEDGER:true});await Promise.all(pending);
  const call=(operation:string,body:unknown)=>relay.fetch(new Request('https://room.internal/directory/'+operation,{method:'POST',body:JSON.stringify(body)}));
  const input={requestId:'current-creation-0000',request:'settings',mode:'practice'};
  const first=await (await call('reserve',input)).json() as {code:string;createdAt:number};
  assert.equal(first.createdAt,now);
  const reply={identity:{roomCode:first.code,token:'original-token'}};
  assert.equal((await call('complete',{requestId:input.requestId,code:first.code,reply})).status,200);
  for(let index=0;index<101;index++){
    await storage.put('creation:expired-'+index.toString().padStart(3,'0'),{...input,code:'ABC234',reservedAt:now-CREATION_RECEIPT_TTL_MS,reply});
  }
  const undated='creation:old-without-any-timestamp';
  await storage.put(undated,{...input,code:'ABC234',reply});
  const cleanupInterval=15*60_000;
  assert.equal(await storage.getAlarm(),now+cleanupInterval);
  const runAlarm=async(at:number)=>{now=at;storage.alarmAt=null;await relay.alarm();};
  await runAlarm(now+cleanupInterval);
  assert.deepEqual([...(await storage.list({prefix:'creation:'})).keys()],['creation:'+input.requestId,undated]);
  assert.equal(await storage.getAlarm(),first.createdAt+CREATION_RECEIPT_TTL_MS);
  const migrated=await storage.get<{createdAt:number;reply:unknown}>(undated);
  assert.deepEqual({createdAt:migrated?.createdAt,reply:migrated?.reply},{createdAt:now,reply});
  now=first.createdAt+CREATION_RECEIPT_TTL_MS-1;
  assert.deepEqual((await (await call('reserve',input)).json() as {reply:unknown}).reply,reply);
  assert.equal((await call('reserve',{...input,request:'different settings'})).status,409);
  await runAlarm(now+1);
  assert.equal(await storage.get('creation:'+input.requestId),undefined);
  assert.equal(await storage.getAlarm(),migrated!.createdAt+CREATION_RECEIPT_TTL_MS);
  const replacement=await (await call('reserve',{...input,request:'different settings'})).json() as {createdAt:number;reply?:unknown};
  assert.equal(replacement.createdAt,now);
  assert.equal(replacement.reply,undefined);
});
