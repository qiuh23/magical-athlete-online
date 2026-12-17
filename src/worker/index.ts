import { assignFixedNickname, migrateCnMembers, migrateCnRoom, requestedNickname, readSiteEdition, validateSiteRegistry, redactLegacyEvent, validateCnLegacyDisplay, CN_COMMUNICATION_DISABLED, CN_NICKNAME_FIXED } from '../shared/site-policy.js';
import { PUBLIC_EVENT_BATCH_BYTES, validatePublicEventBatch, publicEventBatch } from '../shared/public-events.js';
import { createBrowserRoom, reconcileRoster, reduceRoomAction, projectRoom, validateActionEnvelope, updateOwnerPresence } from '../shared/room-core.js';
import { admitCreation, CREATE_WINDOW_MS, CREATE_RATE_ERROR } from '../shared/create-rate.js';
import { immediateRoomAction } from '../shared/automation.js';
import { timeoutRoomAction } from '../engine/runtime.js';
import { secureRandomSeed } from '../shared/random.js';
import { DurableObject } from 'cloudflare:workers';
import { CREATION_RECEIPT_TTL_MS, MAX_SPECTATORS, PLAYER_COLORS, RULES_STATUS } from '../shared/constants.js';
import type { ActionEnvelope, ActionReply, CharacterPool, ChatReply, ChatState, GameMode, Identity, Phase, RenameReply, RoomSummary, RoomView } from '../shared/types.js';
import { appendChat, appendPlayerChat, chatBatch, deduplicateStoredNicknames, uniqueNickname, validateChatSend, validateNickname } from '../shared/chat.js';
import type { RelayJoinReply, RelayMetadata, RelayServerMessage } from '../shared/relay.js';
import { personalRoom, roomExpiry, type RoomClosure, type RoomCloseReason } from '../shared/room-lifecycle.js';
import { continuationAction, continuationPaused, offerContinuation, updateContinuation } from '../shared/room-continuation.js';
import { legacyRoomConfig, legacyPoolForConfig, validateRoomConfig, validateRoomConfigForPlayers, ROOM_CAPACITY_MESSAGE, type RoomConfig } from '../shared/room-config.js';

import { connectivityInfo, multiplayerQuota, trustedOrigins } from '../shared/backend-protocol.js';
import { adminTokenConfigured, moderationAction, redactChat, routeOperation, SECURITY_UNAVAILABLE, type ModerationAction } from '../shared/security.js';
import { securityAlert, mergeModeration, appendSecurity, securityCall, securityLedgerCleanup, securityLedgerFetch, type ModerationState } from './security-ledger.js';
interface Env { SITE_EDITION?:string; ROOMS: DurableObjectNamespace<RoomRelay>; ASSETS: Fetcher; PUBLIC_ORIGINS?:string; DUAL_BACKEND_ENABLED?:string; MULTIPLAYER_ROOM_LIMIT?:string; MAX_ACTIVE_ROOMS?:string; BACKENDS_CONFIG_JSON?:string; SECURITY_ADMIN_TOKEN?:string; SECURITY_MAX_BYTES?:string; SECURITY_TEST_NO_LEDGER?:boolean }
interface StoredMember { nicknameId?:string; nicknameBadge?:number; isAI?:boolean; id:string; name:string; seat:number; tokenHash:string; renameUsed?:boolean }
interface StoredSpectator { nicknameId?:string; nicknameBadge?:number; id:string; name:string; tokenHash:string }
interface RoomRecord {
  siteEdition?:'cn'|'global';
  /** New rooms compute here. Absence preserves existing browser-host saves. */
  serverRoom?:import('../shared/types.js').Room;
  moderation?:ModerationState;
  config?:RoomConfig; configFrozen?:boolean; creationRequestId?:string;
  pendingConfiguration?:{actorId:string;actionId:string;requestIds:string[];envelope:ActionEnvelope;config:RoomConfig};
  characterPool?:CharacterPool; chat?:ChatState;
  pendingRematch?:{actorId:string;actionId:string;requestIds:string[];envelope:ActionEnvelope};
  rematchVersion?:number;
  mode?:GameMode; code:string; authorityId:string; adminHostId:string; ownerId?:string; maxPlayers:number; timeoutSeconds:number;
  phase:Phase; createdAt:number; expiresAt:number; members:StoredMember[]; spectators?:StoredSpectator[];
  joiningLockId?:string;
  pendingClose?:{actorId:string;requestId:string;duplicateRequestIds?:string[];envelope:ActionEnvelope};
  pendingOwnerTransfer?:{actorId:string;targetId:string;actionId:string;requestIds:string[];envelope:ActionEnvelope};
  ownerTransferVersion?:number;
  closedAt?:number;
  hostLeftAt?:number;
  hostSeenAt?:number;
}
interface Connection {
  ip?:string;
  connectionId:string; acceptedAt:number; playerId?:string; authority?:boolean; authorityLeaseAt?:number; hostLeaseAt?:number;
  windowAt:number; count:number;
}
const CODE = /^[A-Z2-9]{6}$/;
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const PHASES = new Set<Phase>(['lobby','draft','selection','race','results','finished','paused']);
const AUTH_TIMEOUT_MS = 10_000;
const AUTHORITY_LEASE_MS = 35_000;
const DIRECTORY_ID = '__room_directory__';
interface RoomReservation { requestId:string; request:string; code:string; mode:GameMode; reservedAt:number; createdAt?:number; reply?:RelayJoinReply }
const receiptCreatedAt=(receipt:RoomReservation,now:number)=>receipt.createdAt??receipt.reservedAt??now;
interface CapacitySlot { code:string; requestId?:string; reservedAt:number; expiresAt?:number; confirmedAt?:number; revision?:number }
const RESERVATION_TTL_MS = 60_000;
const CAPACITY_RECHECK_MS = 60_000;
const CREATION_CLEANUP_INTERVAL_MS = 15 * 60_000;
const ROOM_CLOSED_MESSAGE = '房间已解散，请创建或加入其他房间。';
const CLIENT_BYTES = 8_192;
const HOST_BYTES = 262_144;
const codeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const requestWindows = new Map<string,{ at:number; count:number }>();

class HttpError extends Error { constructor(readonly status:number,message:string) { super(message); } }
const json = (body:unknown,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const object = (value:unknown):value is Record<string,unknown> => !!value && typeof value==='object' && !Array.isArray(value);
const textId = (value:unknown,max=100):value is string => typeof value==='string' && value.length>0 && value.length<=max && !/[\p{Cc}\p{Cf}]/u.test(value);
const phase = (value:unknown):value is Phase => typeof value==='string' && PHASES.has(value as Phase);
const token = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const sha256 = async(value:string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
function constantEqual(a:string,b:string):boolean { if(a.length!==b.length)return false; let difference=0;for(let i=0;i<a.length;i++)difference|=a.charCodeAt(i)^b.charCodeAt(i);return difference===0; }
function name(value:unknown):string {
  try{return validateNickname(value);}catch(error){throw new HttpError(400,error instanceof Error?error.message:'昵称格式不正确。');}
}
function only(value:Record<string,unknown>,keys:string[]):boolean { return Object.keys(value).every(key=>keys.includes(key)); }
async function body(request:Request):Promise<Record<string,unknown>> {
  if(Number(request.headers.get('content-length'))>4096)throw new HttpError(413,'请求内容过大。');
  if(!request.body)throw new HttpError(400,'缺少请求内容。');
  const reader=request.body.getReader();const chunks:Uint8Array[]=[];let size=0;
  try { for(;;){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>4096){await reader.cancel();throw new HttpError(413,'请求内容过大。');}chunks.push(item.value);} }
  finally { reader.releaseLock(); }
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  let parsed:unknown;try{parsed=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new HttpError(400,'请求格式不正确。');}
  if(!object(parsed))throw new HttpError(400,'请求格式不正确。');return parsed;
}
function httpRate(request:Request):boolean {
  const now=Date.now(),key=request.headers.get('CF-Connecting-IP')??'local';
  let current=requestWindows.get(key);
  if(!current||now-current.at>60_000){current={at:now,count:0};requestWindows.set(key,current);}
  if(requestWindows.size>2048){for(const [address,window] of requestWindows)if(now-window.at>60_000)requestWindows.delete(address);if(requestWindows.size>2048)requestWindows.delete(requestWindows.keys().next().value!);}
  return ++current.count<=120;
}
function originAllowed(request:Request,env:Env):boolean { const origin=request.headers.get('Origin');return origin===null||origin===new URL(request.url).origin||trustedOrigins(env.PUBLIC_ORIGINS).includes(origin); }
function parseIdentity(value:unknown):Identity|null {
  if(!object(value)||!only(value,['roomCode','playerId','token','role'])||(value.role!==undefined&&value.role!=='player'&&value.role!=='spectator')||typeof value.roomCode!=='string'||!CODE.test(value.roomCode)||typeof value.playerId!=='string'||!UUID.test(value.playerId)||typeof value.token!=='string'||!TOKEN.test(value.token))return null;
  return value as unknown as Identity;
}
function actionEnvelope(value:unknown):value is ActionEnvelope {
  if(!object(value)||!only(value,['actionId','expectedVersion','action'])||typeof value.actionId!=='string'||!UUID.test(value.actionId)||!Number.isSafeInteger(value.expectedVersion)||(value.expectedVersion as number)<0||!object(value.action))return false;
  const a=value.action;
  switch(a.type){
    case 'configure':try{return only(a,['type','config'])&&!!validateRoomConfig(a.config);}catch{return false;}
    case 'ready':return only(a,['type','ready'])&&typeof a.ready==='boolean';
    case 'start':return only(a,['type','threePlayerMode'])&&(a.threePlayerMode===undefined||a.threePlayerMode==='single'||a.threePlayerMode==='double');
    case 'pause':case 'resume':case 'resolveDisconnected':case 'roll':case 'next':case 'rematch':case 'close':return only(a,['type']);
    case 'draft':return only(a,['type','characterId'])&&textId(a.characterId,50);
    case 'practice-team':return only(a,['type','characterIds'])&&Array.isArray(a.characterIds)&&[4,6,8].includes(a.characterIds.length)&&a.characterIds.every(id=>textId(id,50));
    case 'select':return only(a,['type','characterIds'])&&Array.isArray(a.characterIds)&&a.characterIds.length>=1&&a.characterIds.length<=2&&a.characterIds.every(id=>textId(id,50));
    case 'choose':return only(a,['type','choiceId','optionId'])&&textId(a.choiceId)&&textId(a.optionId);
    case 'transfer':return only(a,['type','playerId'])&&typeof a.playerId==='string'&&UUID.test(a.playerId);
    default:return false;
  }
}
function actionReply(value:unknown):value is ActionReply {
  return object(value)&&only(value,['ok','error','version','duplicate'])&&typeof value.ok==='boolean'&&(value.error===undefined||textId(value.error,1000))&&(value.version===undefined||(Number.isSafeInteger(value.version)&&(value.version as number)>=0))&&(value.duplicate===undefined||typeof value.duplicate==='boolean');
}

const artifactChecks=new WeakMap<object,Promise<void>>();
async function checkArtifact(request:Request,env:Env):Promise<void>{
  if(env.SECURITY_TEST_NO_LEDGER)return;
  let check=artifactChecks.get(env);
  if(!check){check=(async()=>{const response=await env.ASSETS.fetch(new Request(new URL('/site-edition.json',request.url)));const marker=await response.json() as {siteEdition?:unknown};if(!response.ok||marker.siteEdition!==readSiteEdition(env.SITE_EDITION,true))throw Error('前端产物与 SITE_EDITION 不匹配。');})();artifactChecks.set(env,check);}
  await check;
}
async function handleRequest(request:Request,env:Env):Promise<Response> {
    try {
      const edition=readSiteEdition(env.SITE_EDITION,!env.SECURITY_TEST_NO_LEDGER);
      validateSiteRegistry(env.BACKENDS_CONFIG_JSON,edition,'worker');
      await checkArtifact(request,env);
      const url=new URL(request.url);
      if(url.pathname==='/lobby'||url.pathname.startsWith('/lobby/'))return new Response(null,{status:308,headers:{Location:`https://game-lobby.qiuh23.workers.dev/${url.search}`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
      if(url.pathname==='/backends.json')return json({siteEdition:edition,backends:[{id:edition==='cn'?'aliyun':'cloudflare',origin:'',transport:'worker',enabled:true}]});
      if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
      if(url.pathname==='/api/security/health'&&request.method==='GET'){
        try{return json(await securityCall(env,'health')??{ok:false,warnings:['security-binding-unavailable']});}catch{return json({ok:false,warnings:['security-storage-unavailable']},503);}
      }
      if(!originAllowed(request,env))return json({error:'来源不被允许。'},403);
      if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'}});
      if(!httpRate(request))return json({error:'请求太频繁，请稍后再试。'},429);
      if(!['/api/connectivity','/api/connectivity/ws','/api/browser/health'].includes(url.pathname))await appendSecurity(env,{kind:'network',operation:routeOperation(url.pathname),outcome:'attempt',transport:'http',ip:request.headers.get('CF-Connecting-IP')??undefined});
      if(url.pathname.startsWith('/api/stationmaster/')){
        if(edition==='cn')return json({error:'当前站点已停用交流处置和安全审计。'},404);
        const secret=env.SECURITY_ADMIN_TOKEN,provided=request.headers.get('Authorization')?.replace(/^Bearer /,'')??'';
        if(!adminTokenConfigured(secret)||!constantEqual(secret,provided)){await appendSecurity(env,{kind:'security',operation:'stationmaster-auth',outcome:'denied',transport:'http',ip:request.headers.get('CF-Connecting-IP')??undefined});return json({error:'站长权限验证失败或未配置。'},401);}
        const room=url.pathname.match(/^\/api\/stationmaster\/rooms\/([A-Z2-9]{6})$/i);
        if(room&&request.method==='POST'){const input=moderationAction(await body(request));return env.ROOMS.get(env.ROOMS.idFromName(room[1]!.toUpperCase())).fetch('https://room.internal/moderate/'+room[1]!.toUpperCase(),{method:'POST',body:JSON.stringify(input)});}
        if(url.pathname==='/api/stationmaster/logs'&&request.method==='GET')return json(await securityCall(env,'list',{after:Number(url.searchParams.get('after')??0)}));
        const evidence=url.pathname.match(/^\/api\/stationmaster\/evidence\/(\d+)$/);if(evidence&&request.method==='GET')return json(await securityCall(env,'evidence',{id:Number(evidence[1])}));
        const hold=url.pathname.match(/^\/api\/stationmaster\/logs\/(\d+)\/hold$/);if(hold&&request.method==='POST'){const input=await body(request);if(typeof input.held!=='boolean'||typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>200||!only(input,['held','reason']))throw new HttpError(400,'保全格式错误。');return json(await securityCall(env,'hold',{id:Number(hold[1]),held:input.held,reason:input.reason}));}
        return json({error:'接口不存在。'},404);
      }
      if(url.pathname==='/api/connectivity'&&request.method==='GET')return json({...connectivityInfo('cloudflare'),siteEdition:readSiteEdition(env.SITE_EDITION,!env.SECURITY_TEST_NO_LEDGER)});
      if(url.pathname==='/api/connectivity/ws'&&request.method==='GET'){
        if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'此地址需要WebSocket连接。'},426);
        const pair=new WebSocketPair();pair[1].accept();pair[1].send(JSON.stringify({...connectivityInfo('cloudflare'),siteEdition:readSiteEdition(env.SITE_EDITION,!env.SECURITY_TEST_NO_LEDGER)}));pair[1].close(1000,'probe complete');
        return new Response(null,{status:101,webSocket:pair[0]});
      }
      if(url.pathname==='/api/browser/health'&&request.method==='GET')return json({ok:true,hosting:'browser',transport:'durable-object-websocket'});
      if(url.pathname==='/api/browser/rooms'&&request.method==='GET')return env.ROOMS.get(env.ROOMS.idFromName(DIRECTORY_ID)).fetch('https://room.internal/directory/list');
      if(url.pathname==='/api/browser/rooms'&&request.method==='POST'){
        const input=await body(request);
        if(!only(input,['name','nicknameId','maxPlayers','timeoutSeconds','mode','aiCount','characterPool','config','requestId']))throw new HttpError(400,'请求包含未知字段。');
        const nickname=name(input.name),nicknameId=edition==='cn'&&input.nicknameId!==undefined?requestedNickname(input.name,input.nicknameId):undefined,mode=input.mode??'multiplayer',aiCount=input.aiCount??3,timeoutSeconds=input.timeoutSeconds??120;
        let characterPool=input.characterPool??'original';if(!['original','second-wind','mixed','wurstii','all'].includes(characterPool as string))throw new HttpError(400,'角色牌池无效。');
        if(typeof mode!=='string'||!['multiplayer','practice','ai'].includes(mode))throw new HttpError(400,'比赛模式无效。');
        if(input.aiCount!==undefined&&(!Number.isInteger(aiCount)||(aiCount as number)<1||(aiCount as number)>7))throw new HttpError(400,'AI人数需为1～7。');
        const maxPlayers=mode==='practice'?1:mode==='ai'?(aiCount as number)+1:input.maxPlayers??8;
        if(!Number.isInteger(maxPlayers)||(maxPlayers as number)<(mode==='practice'?1:2)||(maxPlayers as number)>8)throw new HttpError(400,'房间人数需为2～8人。');
        if(!Number.isInteger(timeoutSeconds)||(timeoutSeconds!==0&&((timeoutSeconds as number)<30||(timeoutSeconds as number)>600)))throw new HttpError(400,'超时需为0或30～600秒。');
        let config:RoomConfig;try{config=validateRoomConfigForPlayers(input.config===undefined?legacyRoomConfig(characterPool as CharacterPool,mode==='practice'):validateRoomConfig(input.config),maxPlayers as number,mode==='practice');}catch(error){throw new HttpError(400,error instanceof Error?error.message:'角色包配置无效。');}
        if(input.config!==undefined)characterPool=legacyPoolForConfig(config);
        const requestId=input.requestId??crypto.randomUUID();if(typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{16,100}$/.test(requestId))throw new HttpError(400,'建房请求编号无效。');
        const payload={name:nickname,...(nicknameId?{nicknameId}:{}),maxPlayers,timeoutSeconds,mode,aiCount,characterPool,config,authorityMode:'worker'},directory=env.ROOMS.get(env.ROOMS.idFromName(DIRECTORY_ID));
        // Count once per public POST, across isolates and internal collision retries.
        const key=await sha256(request.headers.get('CF-Connecting-IP')??'local');
        const rate=await directory.fetch('https://room.internal/directory/create-rate',{method:'POST',body:key});
        if(!rate.ok)return rate;
        await rate.body?.cancel();
        for(let attempt=0;attempt<5;attempt++){
          const admission=await directory.fetch('https://room.internal/directory/reserve',{method:'POST',body:JSON.stringify({requestId,request:JSON.stringify(payload),mode})});
          if(!admission.ok)return admission;
          const reservation=await admission.json() as RoomReservation;
          if(reservation.reply){const state=await securityCall<ModerationState>(env,'state',{code:reservation.reply.identity.roomCode});if(edition==='cn'||state?.closed||state?.names.length)return env.ROOMS.get(env.ROOMS.idFromName(reservation.reply.identity.roomCode)).fetch('https://room.internal/creation-result/'+reservation.reply.identity.roomCode);return json(reservation.reply,201);}
          const response=await env.ROOMS.get(env.ROOMS.idFromName(reservation.code)).fetch('https://room.internal/create/'+reservation.code,{method:'POST',body:JSON.stringify({...payload,creationRequestId:requestId})});
          if(response.status===201){const reply=await response.json() as RelayJoinReply;const completed=await directory.fetch('https://room.internal/directory/complete',{method:'POST',body:JSON.stringify({requestId,code:reservation.code,reply})});await completed.body?.cancel();return json(reply,201);}
          if(response.status!==409){
            const status=await env.ROOMS.get(env.ROOMS.idFromName(reservation.code)).fetch('https://room.internal/summary/'+reservation.code);
            const missing=status.status===404||status.status===410;await status.body?.cancel();
            if(missing){const cancelled=await directory.fetch('https://room.internal/directory/cancel',{method:'POST',body:JSON.stringify({requestId,code:reservation.code})});await cancelled.body?.cancel();}
            return response;
          }
          await response.body?.cancel();const cancelled=await directory.fetch('https://room.internal/directory/cancel',{method:'POST',body:JSON.stringify({requestId,code:reservation.code})});await cancelled.body?.cancel();
        }
        return json({error:'暂时无法分配房间码，请稍后再试。'},503);
      }
      const joining=url.pathname.match(/^\/api\/browser\/rooms\/([A-Z2-9]{6})\/join$/i);
      if(joining&&request.method==='POST'){
        const input=await body(request);if(!only(input,['name','nicknameId','role']))throw new HttpError(400,'请求包含未知字段。');
        if(input.role!==undefined&&input.role!=='player'&&input.role!=='spectator')throw new HttpError(400,'加入身份无效。');
        const code=joining[1]!.toUpperCase();
        return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch('https://room.internal/join/'+code,{method:'POST',body:JSON.stringify({name:name(input.name),nicknameId:input.nicknameId,role:input.role??'player'})});
      }
      const leaving=url.pathname.match(/^\/api\/browser\/rooms\/([A-Z2-9]{6})\/leave$/i);
      if(leaving&&request.method==='POST'){
        const identity=parseIdentity(await body(request)),code=leaving[1]!.toUpperCase();
        if(!identity||identity.roomCode!==code)throw new HttpError(400,'退出凭据格式不正确。');
        return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch('https://room.internal/leave/'+code,{method:'POST',body:JSON.stringify(identity)});
      }
      const resuming=url.pathname.match(/^\/api\/browser\/rooms\/([A-Z2-9]{6})\/resume-status$/i);
      if(resuming&&request.method==='POST'){
        const identity=parseIdentity(await body(request)),code=resuming[1]!.toUpperCase();
        if(!identity||identity.roomCode!==code)throw new HttpError(400,'返回房间凭据格式不正确。');
        return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch('https://room.internal/resume-status/'+code,{method:'POST',body:JSON.stringify(identity)});
      }
      const upgrading=url.pathname.match(/^\/api\/browser\/ws\/([A-Z2-9]{6})$/i);
      if(upgrading&&request.method==='GET'){
        if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'此地址需要WebSocket连接。'},426);
        const code=upgrading[1]!.toUpperCase();
        const forwarded=new Request('https://room.internal/ws/'+code,request);forwarded.headers.set('X-Security-IP',request.headers.get('CF-Connecting-IP')??'unknown');
        return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(forwarded);
      }
      return json({error:'接口不存在。'},404);
    } catch(error) { return json({error:error instanceof HttpError?error.message:error instanceof Error&&(error.message===SECURITY_UNAVAILABLE||/SITE_EDITION|前端产物/.test(error.message))?error.message:'中继暂时不可用，请保留网页并稍后重试。'},error instanceof HttpError?error.status:503); }
}

export default {
  async fetch(request:Request,env:Env):Promise<Response>{
    const response=await handleRequest(request,env);
    // Upgrade responses retain their platform-owned socket unchanged.
    if(response.status===101||!new URL(request.url).pathname.startsWith('/api/'))return response;
    const headers=new Headers(response.headers);headers.set('Vary','Origin');
    const origin=request.headers.get('Origin');if(origin&&originAllowed(request,env))headers.set('Access-Control-Allow-Origin',origin);
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  },
};

/** New rooms own authoritative game state here; legacy rooms retain their browser archive. */
export class RoomRelay extends DurableObject<Env> {
  private record:RoomRecord|null=null;
  private closed:RoomClosure|null=null;
  private readonly snapshots=new Map<string,RoomView>();
  private serial:Promise<unknown>=Promise.resolve();
  constructor(ctx:DurableObjectState,env:Env){
    super(ctx,env);
    readSiteEdition(env.SITE_EDITION,!env.SECURITY_TEST_NO_LEDGER);
    ctx.blockConcurrencyWhile(async()=>{
      this.record=await ctx.storage.get<RoomRecord>('room')??null;this.closed=await ctx.storage.get<RoomClosure>('closed')??null;
      if(this.record?.siteEdition&&this.record.siteEdition!==readSiteEdition(env.SITE_EDITION,!env.SECURITY_TEST_NO_LEDGER))throw Error('存档站点策略与 SITE_EDITION 不匹配。');
      if(this.record){const moderation=await securityCall<ModerationState>(env,'state',{code:this.record.code});if(moderation){this.record.moderation=mergeModeration(this.record.moderation,moderation);this.redact();if(this.record.moderation.closed){await this.closePersonal('dismissed',Date.now(),{},undefined,true,true);return;}}}
      if(this.record){
        this.applySitePolicy();if(this.cn)await ctx.storage.put('room',this.record);
        const healed=this.cn?[...this.record.members,...(this.record.spectators??[])]:deduplicateStoredNicknames([...this.record.members,...(this.record.spectators??[])]);
        const members=this.record.members.map(person=>({...person,name:healed.find(member=>member.id===person.id)!.name}));
        const spectators=this.record.spectators?.map(person=>({...person,name:healed.find(member=>member.id===person.id)!.name}));
        if(members.some((person,index)=>person.name!==this.record!.members[index]!.name)||spectators?.some((person,index)=>person.name!==this.record!.spectators![index]!.name)){
          const repaired={...this.record,members,spectators};await ctx.storage.put('room',repaired);this.record=repaired;
        }
        const ownerId=this.record.ownerId??this.record.authorityId;
        if(this.record.ownerId!==ownerId||this.record.adminHostId!==ownerId){this.record={...this.record,ownerId,adminHostId:ownerId};await ctx.storage.put('room',this.record);}
      }
      if(this.record&&this.record.closedAt!==undefined){await this.closePersonal('dismissed',this.record.closedAt,{},undefined,false);return;}
      // Hibernation preserves sockets and their platform ping timestamps. A
      // genuine restart without sockets starts (or preserves) owner absence.
      if(this.record&&this.record.closedAt===undefined)await this.refreshHostPresence(this.record.hostSeenAt===undefined?Date.now():Math.min(Date.now(),this.record.hostSeenAt+AUTHORITY_LEASE_MS));
      if(this.record?.serverRoom)await this.broadcastWorker();
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'));
  }
  private get cn():boolean {return readSiteEdition(this.env.SITE_EDITION,!this.env.SECURITY_TEST_NO_LEDGER)==='cn';}
  private applySitePolicy(record:RoomRecord|null=this.record):void {
    if(!record||!this.cn)return;
    record.siteEdition='cn';
    migrateCnMembers([...record.members,...(record.spectators??[])]);
    record.chat={messages:[],latestId:0,windows:{}};
    if(record.serverRoom){
      for(const person of [...record.serverRoom.game.players,...(record.serverRoom.spectators??[])]){const member=[...record.members,...(record.spectators??[])].find(m=>m.id===person.id);if(member){person.nicknameId=member.nicknameId;person.nicknameBadge=member.nicknameBadge;}}
      migrateCnRoom(record.serverRoom);
    }
  }
  private run<T>(operation:()=>Promise<T>):Promise<T>{const next=this.serial.then(operation,operation);this.serial=next.catch(()=>{});return next;}
  private redact():void {
    this.applySitePolicy();
    const record=this.record;if(!record)return;const moderation=record.moderation;if(!moderation)return;
    record.chat=redactChat(record.chat,new Set(moderation.hidden),new Set(moderation.names));
    record.members=record.members.map(member=>!this.cn&&moderation.names.includes(member.id)?{...member,name:'成员'+member.id.slice(0,8),renameUsed:true}:member);
    record.spectators=record.spectators?.map(member=>!this.cn&&moderation.names.includes(member.id)?{...member,name:'成员'+member.id.slice(0,8)}:member);
    if(record.serverRoom){record.serverRoom.chat=structuredClone(record.chat);record.serverRoom.game.players=record.serverRoom.game.players.map(player=>{const member=record.members.find(m=>m.id===player.id);return member?{...player,name:member.name,renameUsed:!!member.renameUsed}:player;});if(moderation.names.length)record.serverRoom.game.logs=record.serverRoom.game.logs.map(event=>event.id<=(moderation.logThrough??0)?{...event,text:'[历史文字记录的昵称已由站长处理]'}:event);}
  }
  private async publication(playerId:string,operation:string):Promise<void>{
    const room=this.record!;if(room.moderation?.restricted.includes(playerId)||room.moderation?.names.includes(playerId))throw Error('此成员已被站长限制聊天和改名。');
    await appendSecurity(this.env,{kind:'security',operation,outcome:'authorized',roomCode:room.code,playerId});
  }
  private async moderate(input:ModerationAction):Promise<Response>{
    if(this.cn)throw new HttpError(404,'当前站点已停用交流处置和安全审计。');
    const room=await this.valid();this.redact();
    if(input.action==='inspect')return json({code:room.code,members:[...room.members,...(room.spectators??[])].map(({id,name})=>({id,name,restricted:!!room.moderation?.restricted.includes(id)||!!room.moderation?.names.includes(id)})),messages:room.chat?.messages??[]});
    const person='memberId' in input?this.participant(input.memberId):undefined;if('memberId' in input&&!person)throw new HttpError(404,'成员不存在。');
    const message=input.action==='hide-chat'?room.chat?.messages.find(message=>message.id===input.seq&&!message.hidden):undefined;if(input.action==='hide-chat'&&!message)throw new HttpError(404,'当前聊天窗口中没有这条消息，或已经隐藏。');
    const kind=input.action==='hide-chat'?'hidden':input.action==='restrict-member'?'restricted':input.action==='reset-name'?'name':'closed',target=input.action==='hide-chat'?String(input.seq):input.action==='close-room'?room.code:input.memberId;
    const result=await securityCall<{id:number}>(this.env,'disposition',{code:room.code,kind,target,event:{kind:'admin',operation:input.action,outcome:'enforced',roomCode:room.code,target,reason:input.reason},evidence:message?{seq:message.id,text:message.text,senderId:message.senderId,senderName:message.senderName,sentAt:message.sentAt}:input.action==='reset-name'?{memberId:person!.id,name:person!.name,eventThrough:Math.max(0,this.record?.serverRoom?.game.logs.at(-1)?.id??0,...[...this.snapshots.values()].map(view=>view.logs.at(-1)?.id??0))}:undefined});
    const moderation=await securityCall<ModerationState>(this.env,'state',{code:room.code});if(moderation)room.moderation=mergeModeration(room.moderation,moderation);this.redact();
    if(input.action==='close-room')await this.closePersonal('dismissed',Date.now(),{},undefined,true,true);
    else {try{await this.ctx.storage.put('room',this.record!);}catch{console.error('MODERATION_ROOM_SAVE_FAILED: independent ledger remains authoritative.');}this.notify({type:'chat',...chatBatch(this.record!.chat)});this.notify({type:'roster',meta:this.metadata()});if(this.record?.serverRoom)await this.broadcastWorker();else for(const socket of this.sockets()){const id=this.attachment(socket)?.playerId,snapshot=id?this.snapshots.get(id):undefined;if(snapshot)this.send(socket,{type:'snapshot',room:this.decorate(snapshot)});}await this.publishDirectory();}
    return json({ok:true,recordId:result?.id});
  }
  private attachment(socket:WebSocket):Connection|null { try{return socket.deserializeAttachment() as Connection|null;}catch{return null;} }
  private sockets():WebSocket[]{return this.ctx.getWebSockets().filter(socket=>socket.readyState===WebSocket.OPEN);}
  private expiry(room=this.record!):number {return roomExpiry({...room,pause:room.serverRoom?.pause,continuation:room.serverRoom?.continuation});}
  private spectator(playerId:string):StoredSpectator|undefined {return this.record?.spectators?.find(person=>person.id===playerId);}
  private participant(playerId:string):StoredMember|StoredSpectator|undefined {return this.record?.members.find(person=>person.id===playerId)??this.spectator(playerId);}
  private summary():RoomSummary {
    const room=this.record!;
    return {visibility:room.config?.visibility??'public',code:room.code,hostName:room.members.find(person=>person.id===room.ownerId)?.name??room.members[0]?.name??'房主',phase:room.phase,playerCount:room.members.length,maxPlayers:room.maxPlayers,spectatorCount:(room.spectators??[]).filter(person=>this.online(person.id)).length,createdAt:room.createdAt,expiresAt:this.expiry(),authorityOnline:this.computationOnline(),mode:room.mode??'multiplayer'};
  }
  private async publishDirectory():Promise<void> {
    if(!this.env.ROOMS||!this.record)return;
    const room=this.record,listed=room.mode!=='practice'&&room.closedAt===undefined&&this.expiry(room)>Date.now();
    // A transient directory failure must never turn an already committed room
    // or identity into a misleading failed join. Auth/reconnect retries publish.
    try{const response=await this.env.ROOMS.get(this.env.ROOMS.idFromName(DIRECTORY_ID)).fetch('https://room.internal/directory/'+(listed?'upsert':'remove'),{method:'POST',body:JSON.stringify(listed?this.summary():{code:room.code})});await response.body?.cancel();}catch{}
  }
  private async directory(request:Request,operation:string):Promise<Response> {
    if(operation==='create-rate'&&request.method==='POST'){
      const key='create-rate:'+await request.text();
      const window=admitCreation(await this.ctx.storage.get<number[]>(key));
      if(!window)return json({error:CREATE_RATE_ERROR},429);
      await this.ctx.storage.put(key,window);
      return json({ok:true});
    }
    if(operation==='reserve'&&request.method==='POST'){
      const input=await request.json() as {requestId:string;request:string;mode:GameMode};
      if(!/^[a-zA-Z0-9_-]{16,100}$/.test(input.requestId)||typeof input.request!=='string'||!['multiplayer','practice','ai'].includes(input.mode))throw new HttpError(400,'建房请求格式无效。');
      let reservation:RoomReservation|undefined;
      await this.ctx.storage.transaction(async txn=>{
        const now=Date.now();
        await this.importDirectoryCapacity(txn,now);
        const key='creation:'+input.requestId,prior=await txn.get<RoomReservation>(key);
        if(prior&&receiptCreatedAt(prior,now)+CREATION_RECEIPT_TTL_MS>now){if(prior.request!==input.request)throw new HttpError(409,'同一建房请求编号不能用于不同设置。');reservation=prior;return;}
        const slots=await txn.list<CapacitySlot>({prefix:'capacity:'});
        if(input.mode==='multiplayer'&&slots.size>=multiplayerQuota(this.env.DUAL_BACKEND_ENABLED==='true',this.env.MULTIPLAYER_ROOM_LIMIT,this.env.MAX_ACTIVE_ROOMS))throw new HttpError(409,ROOM_CAPACITY_MESSAGE);
        let code:string;do{code=Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>codeAlphabet[b%codeAlphabet.length]).join('');}while(await txn.get('capacity:'+code)||await txn.get('directory:'+code));
        reservation={...input,code,reservedAt:now,createdAt:now};await txn.put(key,reservation);
        if(input.mode==='multiplayer')await txn.put('capacity:'+code,{code,requestId:input.requestId,reservedAt:reservation.reservedAt,revision:1} satisfies CapacitySlot);
      });
      return json(reservation);
    }
    if((operation==='complete'||operation==='cancel')&&request.method==='POST'){
      const input=await request.json() as {requestId:string;code:string;reply?:RelayJoinReply};
      await this.ctx.storage.transaction(async txn=>{
        const key='creation:'+input.requestId,prior=await txn.get<RoomReservation>(key);
        if(!prior||prior.code!==input.code)return;
        if(operation==='complete'){
          if(!input.reply||input.reply.identity.roomCode!==prior.code)throw new HttpError(400,'建房确认格式无效。');
          const now=Date.now(),createdAt=receiptCreatedAt(prior,now);
          if(createdAt+CREATION_RECEIPT_TTL_MS<=now)await txn.delete(key);
          else await txn.put(key,{...prior,createdAt,reply:input.reply});
        }else{
          await txn.delete(key);
          const slot=await txn.get<CapacitySlot>('capacity:'+prior.code);
          if(slot?.requestId===input.requestId)await txn.delete('capacity:'+prior.code);
        }
      });
      return json({ok:true});
    }
    if(operation==='validate-reservation'&&request.method==='POST'){
      const input=await request.json() as {requestId:string;code:string};
      const prior=await this.ctx.storage.get<RoomReservation>('creation:'+input.requestId);
      const slot=prior?.mode==='multiplayer'?await this.ctx.storage.get<CapacitySlot>('capacity:'+input.code):undefined;
      const now=Date.now();
      if(!prior||prior.code!==input.code||receiptCreatedAt(prior,now)+CREATION_RECEIPT_TTL_MS<=now||(prior.mode==='multiplayer'&&slot?.requestId!==input.requestId))throw new HttpError(409,'建房预留已过期，请重试。');
      return json({ok:true});
    }
    if(operation==='upsert'&&request.method==='POST'){
      const entry=await request.json() as RoomSummary;
      if(!CODE.test(entry.code))throw new HttpError(400,'房间码格式不正确。');
      await this.ctx.storage.transaction(async txn=>{
        if(entry.mode==='practice')await txn.delete('directory:'+entry.code);else await txn.put('directory:'+entry.code,entry);
        if((entry.mode??'multiplayer')==='multiplayer'){
          const slot=await txn.get<CapacitySlot>('capacity:'+entry.code);
          await txn.put('capacity:'+entry.code,{...slot,code:entry.code,reservedAt:slot?.reservedAt??Date.now(),expiresAt:entry.expiresAt,confirmedAt:Date.now(),revision:(slot?.revision??0)+1} satisfies CapacitySlot);
        }else await txn.delete('capacity:'+entry.code);
      });return json({ok:true});
    }
    if(operation==='remove'&&request.method==='POST'){
      const entry=await request.json() as {code:string};if(!CODE.test(entry.code))throw new HttpError(400,'房间码格式不正确。');
      await this.ctx.storage.transaction(async txn=>{await txn.delete('directory:'+entry.code);await txn.delete('capacity:'+entry.code);});return json({ok:true});
    }
    if(operation==='list'&&request.method==='GET'){
      const entries:RoomSummary[]=[];let startAfter:string|undefined;
      for(;;){
        const page=await this.ctx.storage.list<RoomSummary>({prefix:'directory:',limit:1000,...(startAfter?{startAfter}:{})});
        entries.push(...page.values());if(page.size<1000)break;startAfter=[...page.keys()].at(-1)!;
      }
      const rooms:RoomSummary[]=[];
      for(let offset=0;offset<entries.length;offset+=20){
        const results=await Promise.all(entries.slice(offset,offset+20).map(async entry=>{
          const key='directory:'+entry.code;
          if(entry.mode==='practice'){await this.ctx.storage.delete(key);return;}
          try{
            const response=await this.env.ROOMS.get(this.env.ROOMS.idFromName(entry.code)).fetch('https://room.internal/summary/'+entry.code);
            if(response.status===404||response.status===410){await response.body?.cancel();await this.ctx.storage.delete(key);await this.ctx.storage.delete('capacity:'+entry.code);return;}
            if(!response.ok){await response.body?.cancel();return;}
            const fresh=await response.json() as RoomSummary;
            if(fresh.mode==='practice'||fresh.expiresAt<=Date.now()){await this.ctx.storage.delete(key);return;}
            // Presence changes already publish their own durable entry. A list
            // must not resurrect a room removed while this summary was read.
            return fresh.visibility==='private'?undefined:fresh;
          }catch{return;}
        }));
        rooms.push(...results.filter((entry):entry is RoomSummary=>!!entry));
      }
      const capacity=await this.capacity();
      return json({rooms:rooms.sort((a,b)=>b.createdAt-a.createdAt||a.code.localeCompare(b.code)),capacity});
    }
    return json({error:'接口不存在。'},404);
  }
  /** Pre-limit deployments only stored directory entries. Conservatively import
   * live-looking multiplayer entries in the same transaction as admission. */
  private async importDirectoryCapacity(txn:DurableObjectTransaction,now:number):Promise<void>{
    let startAfter:string|undefined;
    for(;;){
      const entries=await txn.list<RoomSummary>({prefix:'directory:',limit:1000,...(startAfter?{startAfter}:{})});
      for(const entry of entries.values())if((entry.mode??'multiplayer')==='multiplayer'&&entry.expiresAt>now&&!await txn.get('capacity:'+entry.code)){
        await txn.put('capacity:'+entry.code,{code:entry.code,reservedAt:now,expiresAt:entry.expiresAt,confirmedAt:0,revision:1} satisfies CapacitySlot);
      }
      if(entries.size<1000)return;startAfter=[...entries.keys()].at(-1)!;
    }
  }
  private async capacity():Promise<{used:number;limit:number}>{
    let used=0;
    await this.ctx.storage.transaction(async txn=>{await this.importDirectoryCapacity(txn,Date.now());used=(await txn.list({prefix:'capacity:'})).size;});
    return {used,limit:multiplayerQuota(this.env.DUAL_BACKEND_ENABLED==='true',this.env.MULTIPLAYER_ROOM_LIMIT,this.env.MAX_ACTIVE_ROOMS)};
  }
  private async scheduleCreationCleanup(hasRateWindow=false):Promise<void>{
    // Also bootstraps legacy directories on their first request after upgrade.
    const scheduled=await this.ctx.storage.getAlarm(),due=Date.now()+CREATION_CLEANUP_INTERVAL_MS;
    if(scheduled===null||(hasRateWindow&&scheduled>due))await this.ctx.storage.setAlarm(due);
  }
  private async cleanupCreations():Promise<void>{
    const now=Date.now();
    let next=Infinity,startAfter:string|undefined;
    for(;;){
      const windows=await this.ctx.storage.list<number[]>({prefix:'create-rate:',limit:100,...(startAfter?{startAfter}:{})});
      const expired:string[]=[];
      for(const [key,times] of windows){
        const expiry=times.at(-1)!+CREATE_WINDOW_MS;
        if(expiry<=now)expired.push(key);
        else next=Math.min(next,expiry);
      }
      if(expired.length)await this.ctx.storage.delete(expired);
      if(windows.size<100)break;
      startAfter=[...windows.keys()].at(-1);
    }
    startAfter=undefined;
    for(;;){
      const page=await this.ctx.storage.transaction(async txn=>{
        const entries=await txn.list<RoomReservation>({prefix:'creation:',limit:100,...(startAfter?{startAfter}:{})});
        let earliest=Infinity;
        for(const [key,receipt] of entries){
          const createdAt=receiptCreatedAt(receipt,now),expiresAt=createdAt+CREATION_RECEIPT_TTL_MS;
          if(expiresAt<=now)await txn.delete(key);
          else{
            earliest=Math.min(earliest,expiresAt);
            if(receipt.createdAt===undefined)await txn.put(key,{...receipt,createdAt});
          }
        }
        return {earliest,cursor:entries.size===100?[...entries.keys()].at(-1):undefined};
      });
      next=Math.min(next,page.earliest);
      if(!page.cursor)break;
      startAfter=page.cursor;
    }
    if(Number.isFinite(next))await this.ctx.storage.setAlarm(Math.max(next,now+CREATION_CLEANUP_INTERVAL_MS));
  }
  /** Run remote checks outside this object's mutation queue: a queried room may
   * itself be waiting for a directory upsert. Compare the observed durable slot
   * and entry before applying each result so newer publications always win. */
  private async reapCapacity():Promise<void>{
    const now=Date.now(),slots=await this.ctx.storage.list<CapacitySlot>({prefix:'capacity:'});
    for(const [key,slot]of slots){
      const due=slot.expiresAt===undefined?slot.reservedAt+RESERVATION_TTL_MS:Math.min(slot.expiresAt,(slot.confirmedAt??0)+CAPACITY_RECHECK_MS);
      if(due>now)continue;
      const observedEntry=await this.ctx.storage.get<RoomSummary>('directory:'+slot.code);
      try{
        const response=await this.env.ROOMS.get(this.env.ROOMS.idFromName(slot.code)).fetch('https://room.internal/summary/'+slot.code);
        const missing=response.status===404||response.status===410;
        const fresh=response.ok?await response.json() as RoomSummary:undefined;
        if(!fresh)await response.body?.cancel();
        if(!missing&&!fresh)continue;
        await this.ctx.storage.transaction(async txn=>{
          const current=await txn.get<CapacitySlot>(key),entry=await txn.get<RoomSummary>('directory:'+slot.code);
          if(JSON.stringify(current)!==JSON.stringify(slot)||JSON.stringify(entry)!==JSON.stringify(observedEntry))return;
          if(missing){
            await txn.delete(key);await txn.delete('directory:'+slot.code);
            if(slot.requestId){const receipt=await txn.get<RoomReservation>('creation:'+slot.requestId);if(receipt?.code===slot.code&&!receipt.reply)await txn.delete('creation:'+slot.requestId);}
          }else await txn.put(key,{...slot,expiresAt:fresh!.expiresAt,confirmedAt:Date.now(),revision:(slot.revision??0)+1} satisfies CapacitySlot);
        });
      }catch{/* Keep the reservation on an uncertain network result. */}
    }
  }
  private authorityDeadline(socket:WebSocket,state:Connection):number {
    // Platform-maintained auto-response timestamps survive hibernation. Raw
    // ping/pong therefore renews liveness without waking this object to write.
    const ping=this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime()??0;
    return Math.max(state.authorityLeaseAt??state.acceptedAt,ping)+AUTHORITY_LEASE_MS;
  }
  private retireAuthority(socket:WebSocket,code:number,reason:string):void {
    const state=this.attachment(socket);if(!state?.authority)return;
    state.authority=false;delete state.playerId;socket.serializeAttachment(state);
    try{socket.close(code,reason);}catch{}
    this.notify({type:'roster',meta:this.metadata()});this.notify({type:'host-status',online:false});
  }
  private authority():WebSocket|undefined {
    if(this.record?.closedAt!==undefined)return undefined;
    const socket=this.sockets().find(socket=>this.attachment(socket)?.authority===true);
    if(socket&&this.authorityDeadline(socket,this.attachment(socket)!)<=Date.now()){
      this.retireAuthority(socket,4408,'主持网页心跳已超时，等待重连');return undefined;
    }
    return socket;
  }
  private online(playerId:string):boolean {return this.sockets().some(socket=>this.attachment(socket)?.playerId===playerId);}
  private computationOnline():boolean {return !!this.record?.serverRoom || !!this.authority();}
  private hostDeadline(socket:WebSocket,state:Connection):number {
    return Math.max(state.hostLeaseAt??state.authorityLeaseAt??state.acceptedAt,this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime()??0)+AUTHORITY_LEASE_MS;
  }
  private async refreshHostPresence(leftAt=Date.now()):Promise<void> {
    const room=this.record;if(!room||room.closedAt!==undefined)return;
    const connected=this.sockets().some(socket=>{const state=this.attachment(socket);return !!state&&state.playerId===room.ownerId&&this.hostDeadline(socket,state)>Date.now();});
    if(connected){
      const hostSeenAt=Math.max(...this.sockets().map(socket=>{const state=this.attachment(socket);return state&&state.playerId===room.ownerId?this.hostDeadline(socket,state)-AUTHORITY_LEASE_MS:0;}));
      if(room.hostLeftAt!==undefined||hostSeenAt!==(room.hostSeenAt??0)){
        const next=structuredClone(room);next.hostSeenAt=hostSeenAt;delete next.hostLeftAt;
        if(next.serverRoom&&updateOwnerPresence(next.serverRoom,true,Date.now())){next.serverRoom.version++;next.serverRoom.updatedAt=Date.now();}
        await this.ctx.storage.put('room',next);this.record=next;
      }
    }
    else if(!connected){
      const next=structuredClone(room);next.hostLeftAt??=leftAt;
      const changed=next.serverRoom&&updateOwnerPresence(next.serverRoom,false,next.hostLeftAt);
      if(changed){next.serverRoom!.version++;next.serverRoom!.updatedAt=Date.now();}
      if(changed||room.hostLeftAt===undefined){await this.ctx.storage.put('room',next);this.record=next;}
    }
    if(!connected)await this.ensureAlarmNoLaterThan(this.expiry());
  }
  private send(socket:WebSocket,message:RelayServerMessage):void {try{socket.send(JSON.stringify(message));}catch{try{socket.close(1011,'连接已失效');}catch{}}}
  private notify(message:RelayServerMessage):void {for(const socket of this.sockets())if(this.attachment(socket)?.playerId)this.send(socket,message);}
  private metadata():RelayMetadata {
    this.applySitePolicy();const room=this.record!;
    return {contentRevision:room.moderation?.eventIds.at(-1)??0,...(room.serverRoom?{authorityMode:'worker' as const}:{}),config:structuredClone(room.config??legacyRoomConfig(room.characterPool,room.mode==='practice')),configFrozen:room.phase==='finished'?false:room.configFrozen??room.phase!=='lobby',characterPool:room.characterPool??'original',mode:room.mode??'multiplayer',code:room.code,authorityId:room.authorityId,adminHostId:room.adminHostId,ownerId:room.ownerId,maxPlayers:room.maxPlayers,timeoutSeconds:room.timeoutSeconds,phase:room.phase,createdAt:room.createdAt,expiresAt:room.hostLeftAt===undefined?undefined:this.expiry(),hostLeftAt:room.hostLeftAt,members:room.members.map(({id,name,seat,isAI,renameUsed,nicknameId,nicknameBadge})=>({id,name,seat,nicknameId,nicknameBadge,renameUsed:!!renameUsed,...(isAI?{isAI:true}:{}),connected:!!isAI||this.online(id)})),spectators:(room.spectators??[]).map(({id,name,nicknameId,nicknameBadge})=>({id,name,nicknameId,nicknameBadge,connected:this.online(id)}))};
  }
  private view(playerId:string):RoomView {
    const room=this.record!;
    if(room.serverRoom)return this.decorate(projectRoom(this.workerRoom(),playerId,{authorityId:room.authorityId,authorityOnline:true}));
    return this.decorate({mode:room.mode??'multiplayer',code:room.code,version:1,hostId:room.adminHostId,selfId:playerId,maxPlayers:room.maxPlayers,timeoutSeconds:room.timeoutSeconds,deadline:null,phase:room.phase,round:0,track:'mild',players:this.metadata().members.map(p=>({...p,color:PLAYER_COLORS[p.seat]!,ready:false,score:0,used:[],handCount:0,selected:false,...(p.id===playerId?{hand:[],selection:[]}:{})})),racers:[],logs:[],results:[],rulesStatus:RULES_STATUS});
  }
  private decorate(room:RoomView):RoomView {
    if(this.cn&&!this.record?.serverRoom)validateCnLegacyDisplay(room);
    this.redact();if(this.cn&&!this.record?.serverRoom)room={...room,logs:room.logs.map(redactLegacyEvent),presentationEvents:room.presentationEvents?.map(redactLegacyEvent),rulesStatus:RULES_STATUS,...(room.pending?{pending:{...room.pending,title:'请选择游戏操作。',options:room.pending.options.map((option,index)=>({...option,label:`选项${index+1}`}))}}:{})};if(this.record?.moderation?.names.length)room={...room,logs:room.logs.map(event=>event.id<=(this.record?.moderation?.logThrough??0)?{...event,text:'[历史文字记录的昵称已由站长处理]'}:event),presentationEvents:room.presentationEvents?.map(event=>event.id<=(this.record?.moderation?.logThrough??0)?{...event,text:'[历史文字记录的昵称已由站长处理]'}:event)};
    const spectator=!!this.spectator(room.selfId);
    const players=room.players.map(player=>{const member=this.record!.members.find(person=>person.id===player.id);return {...player,...(member?{name:member.name,nicknameId:member.nicknameId,nicknameBadge:member.nicknameBadge,renameUsed:!!member.renameUsed}:{})};});
    return {...room,contentRevision:this.record!.moderation?.eventIds.at(-1)??0,config:this.metadata().config,configFrozen:this.metadata().configFrozen,players: spectator?players.map(({hand,selection,...publicPlayer})=>publicPlayer):players,...(spectator?{pending:undefined}:{}),characterPool:this.record!.characterPool??'original',chat:structuredClone(this.record!.chat?.messages??[]),chatLatestId:this.record!.chat?.latestId??0,renameRemaining:this.cn||spectator?0:this.record!.members.find(p=>p.id===room.selfId)?.renameUsed?0:1,role:spectator?'spectator':'player',spectators:this.metadata().spectators,createdAt:this.record!.createdAt,hostId:this.record!.adminHostId,ownerId:this.record!.ownerId,expiresAt:this.metadata().expiresAt,hostLeftAt:this.record!.hostLeftAt,hosting:this.record!.serverRoom?'worker':'browser',authorityId:this.record!.authorityId,authorityOnline:this.record!.closedAt===undefined&&this.computationOnline()};
  }
  private async receiveChat(socket:WebSocket,playerId:string,requestId:string,raw:unknown):Promise<void> {
    if(this.cn)throw Error(CN_COMMUNICATION_DISABLED);
    const room=this.record!,person=this.participant(playerId);
    if(!person||('isAI' in person&&person.isAI))throw Error('只有当前房间内的真人成员可以聊天。');
    if(room.moderation?.restricted.includes(playerId)||room.moderation?.names.includes(playerId))throw Error('此成员已被站长限制聊天和改名。');
    const input=validateChatSend(raw),key=`chat-receipt:${playerId}:${input.clientMessageId}`;
    const prior=await this.ctx.storage.get<{request:string;result:ChatReply}>(key);
    if(prior){
      if(prior.result.message&&room.moderation?.hidden.includes(prior.result.message.id)){this.send(socket,{type:'chat',messages:[],latestId:room.chat?.latestId??0,requestId,result:{ok:false,error:'此消息已由站长隐藏。'}});return;}
      const result:ChatReply=prior.request===input.text?{...prior.result,duplicate:true}:{ok:false,error:'同一消息编号不能用于不同内容。'};
      this.send(socket,{type:'chat',...chatBatch(room.chat,room.chat?.latestId??0),requestId,result});return;
    }
    await this.publication(playerId,'chat');
    const next={...room,chat:appendPlayerChat(room.chat,playerId,person.name,input,Date.now())};
    const result:ChatReply={ok:true,message:next.chat.messages.at(-1)!};
    await this.ctx.storage.transaction(async txn=>{await txn.put('room',next);await txn.put(key,{request:input.text,result});});
    this.record=next;
    this.send(socket,{type:'chat',messages:[],latestId:next.chat.latestId,requestId,result});
    this.notify({type:'chat',messages:[result.message!],latestId:next.chat.latestId});
  }
  private async receiveRename(socket:WebSocket,playerId:string,requestId:string,raw:unknown):Promise<void> {
    if(this.cn)throw Error(CN_NICKNAME_FIXED);
    const room=this.record!,person=room.members.find(member=>member.id===playerId);
    if(!person||person.isAI)throw Error('只有真人参赛玩家可以修改昵称。');
    const requested=name(raw),key=`rename-receipt:${playerId}:${requestId}`;
    await this.publication(playerId,'rename');
    const prior=await this.ctx.storage.get<{request:string;result:RenameReply}>(key);
    if(prior){this.send(socket,{type:'rename-result',requestId,result:prior.request===requested?{...prior.result,duplicate:true}:{ok:false,error:'同一请求编号不能用于不同昵称。'}});return;}
    if(room.phase==='lobby')throw Error('请在对局开始后修改昵称。');
    if(person.renameUsed)throw Error('本局已修改过昵称。');
    const finalName=uniqueNickname(requested,[...room.members,...(room.spectators??[])].filter(member=>member.id!==playerId).map(member=>member.name));
    if(finalName===person.name)throw Error('新昵称与当前昵称相同。');
    const next={...room,members:room.members.map(member=>member.id===playerId?{...member,name:finalName,renameUsed:true}:member),chat:appendChat(room.chat,{senderId:playerId,senderName:'系统',text:`${person.name} 已改名为 ${finalName}`,sentAt:Date.now(),kind:'system'})};
    const result:RenameReply={ok:true,name:finalName,remaining:0};
    await this.ctx.storage.transaction(async txn=>{await txn.put('room',next);await txn.put(key,{request:requested,result});});
    this.record=next;
    this.send(socket,{type:'rename-result',requestId,result});
    this.notify({type:'roster',meta:this.metadata()});
    this.notify({type:'chat',messages:[next.chat.messages.at(-1)!],latestId:next.chat.latestId});
    if(this.record?.serverRoom)await this.broadcastWorker();
    await this.publishDirectory();
  }
  private async initialView(playerId:string):Promise<RoomView> {
    if(this.record?.serverRoom)return this.view(playerId);
    if(this.spectator(playerId)){
      const cached=[...this.snapshots.values()].sort((a,b)=>b.version-a.version)[0]??await this.ctx.storage.get<RoomView>('view:'+this.record!.members[0]!.id);
      if(cached)return this.decorate({...cached,selfId:playerId});
    }
    return this.view(playerId);
  }
  private closedNotice():RelayServerMessage {return this.closed?{type:'room-closed',code:this.closed.code,closedAt:this.closed.closedAt,reason:this.closed.reason}:{type:'room-closed',code:this.record!.code,closedAt:this.record!.closedAt!};}
  private stopClosedConnections():void {
    const notice=this.closedNotice();
    for(const socket of this.sockets()){
      this.send(socket,notice);
      const state=this.attachment(socket);if(state){delete state.playerId;state.authority=false;socket.serializeAttachment(state);}
      try{socket.close(4410,ROOM_CLOSED_MESSAGE);}catch{}
    }
  }
  private terminalUpgrade(notice:RelayServerMessage,code=4410,reason=ROOM_CLOSED_MESSAGE):Response {
    // Browsers cannot read an HTTP 410 WebSocket handshake failure. Complete
    // only the transport handshake so returning players receive the tombstone.
    const pair=new WebSocketPair(),[client,server]=Object.values(pair) as [WebSocket,WebSocket],now=Date.now();
    this.ctx.acceptWebSocket(server);server.serializeAttachment({connectionId:crypto.randomUUID(),acceptedAt:now,windowAt:now,count:0} satisfies Connection);
    this.send(server,notice);server.close(code,reason);
    return new Response(null,{status:101,webSocket:client});
  }
  private async valid(updateDirectory=true):Promise<RoomRecord> {
    this.applySitePolicy();
    if(this.closed)throw new HttpError(410,ROOM_CLOSED_MESSAGE);
    if(this.record?.moderation?.closed){await this.closePersonal('dismissed',Date.now(),{},undefined,updateDirectory,true);throw new HttpError(410,ROOM_CLOSED_MESSAGE);}
    if(!this.record||this.expiry()<=Date.now()){
      if(this.record)await this.expire(updateDirectory);
      if(this.closed)throw new HttpError(410,ROOM_CLOSED_MESSAGE);
      if(this.record)return this.record;
      throw new HttpError(404,'房间不存在或已过期，请检查房间码。');
    }
    if(this.record.closedAt!==undefined)throw new HttpError(410,ROOM_CLOSED_MESSAGE);
    return this.record;
  }
  private async save(next:RoomRecord):Promise<void> {this.applySitePolicy(next);await this.ctx.storage.put('room',next);this.record=next;if(next.serverRoom)await this.broadcastWorker();await this.publishDirectory();}
  private workerRoom():import('../shared/types.js').Room {
    const record=this.record!;
    if(!record.serverRoom)throw Error('此房间沿用浏览器计算存档。');
    const room=reconcileRoster(record.serverRoom,this.metadata(),Date.now()).room;
    room.chat=structuredClone(record.chat);
    return room;
  }
  private workerNextAt(now:number,state?:import('../shared/types.js').Room):number {
    if(!this.record?.serverRoom)return Number.MAX_SAFE_INTEGER;
    // Schedule from persisted clocks. Only a committed tick may consume grace.
    const room=state??this.record.serverRoom;
    if(continuationPaused(room))return room.continuation!.deadline;
    if(room.continuation?.stage==='playing'&&!room.game.players.some(p=>!p.isAI&&p.connected))return room.continuation.emptySince===undefined?now+10:roomExpiry(room);
    if(room.pause||room.game.phase==='paused'||room.game.flags.workerFault)return Number.MAX_SAFE_INTEGER;
    if(personalRoom(room)&&!room.continuation&&!room.disconnect?.offline&&!room.game.players.some(player=>player.id===room.ownerId&&player.connected))return Number.MAX_SAFE_INTEGER;
    let candidate:ReturnType<typeof immediateRoomAction>;
    try{candidate=immediateRoomAction({...room,updatedAt:now-1_200},now);}catch{return now+1_000;}
    return Math.min(room.disconnect?.until??Number.MAX_SAFE_INTEGER,room.deadline!==null&&timeoutRoomAction(room.game)?Math.max(now+10,room.deadline):Number.MAX_SAFE_INTEGER,candidate?candidate.reason==='system'?now+10:Math.max(now+10,room.updatedAt+1_200):Number.MAX_SAFE_INTEGER);
  }
  private async broadcastWorker():Promise<void> {
    if(!this.record?.serverRoom)return;
    const room=this.workerRoom();
    // A returning human may be waiting for their own roll, with no AI alarm
    // due. Cancel the empty-room grace now instead of waiting for that alarm.
    if(room.continuation?.emptySince!==undefined&&room.game.players.some(p=>!p.isAI&&p.connected))updateContinuation(room,Date.now());
    if(room.version!==this.record.serverRoom.version){const next={...this.record,serverRoom:room};await this.ctx.storage.put('room',next);this.record=next;}
    for(const socket of this.sockets()){const id=this.attachment(socket)?.playerId;if(id&&this.participant(id))this.send(socket,{type:'snapshot',room:this.view(id)});}
    await this.ensureAlarmNoLaterThan(this.workerNextAt(Date.now()));
  }
  private async commitWorker(playerId:string,envelope:ActionEnvelope,automatic=false,background=false):Promise<ActionReply> {
    const key=`action-receipt:${playerId}:${envelope.actionId}`,request=JSON.stringify(envelope.action);
    const prior=await this.ctx.storage.get<{request:string;result:ActionReply}>(key);
    if(prior)return prior.request===request?{...prior.result,duplicate:true}:{ok:false,error:'同一操作编号不能用于不同操作。'};
    const original=this.workerRoom();let nextRoom=original,result:ActionReply;
    if(envelope.expectedVersion!==original.version&&!(continuationAction(envelope.action)&&envelope.expectedVersion<=original.version))result={ok:false,error:'画面已更新，请同步后重试。',version:original.version};
    else if(original.game.flags.workerFault&&envelope.action.type!=='close')result={ok:false,error:'本房间的规则结算已暂停，原始状态已保存，请保留房间供排查或由房主解散。',version:original.version};
    else try{nextRoom=reduceRoomAction(original,playerId,envelope.action,{now:Date.now(),rematchSeed:envelope.action.type==='rematch'?secureRandomSeed():0,automatic});result={ok:true,version:nextRoom.version};}
    catch(error){
      result={ok:false,error:error instanceof Error?error.message:'操作未能完成。',version:original.version};
      if(background)nextRoom=this.workerFault(original,error,{playerId,envelope});
    }
    const next:RoomRecord={...this.record!,chat:nextRoom.chat,serverRoom:nextRoom,phase:nextRoom.game.phase,adminHostId:nextRoom.hostId,ownerId:nextRoom.ownerId,config:nextRoom.game.config,configFrozen:nextRoom.configFrozen,characterPool:nextRoom.game.characterPool,members:this.record!.members.filter(member=>nextRoom.game.players.some(player=>player.id===member.id)).map(member=>({...member,renameUsed:!!nextRoom.game.players.find(player=>player.id===member.id)?.renameUsed}))};
    if(next.ownerId!==this.record!.ownerId){if(next.ownerId&&this.online(next.ownerId))delete next.hostLeftAt;else next.hostLeftAt=Date.now();}
    await this.ctx.storage.transaction(async txn=>{
      await txn.put('room',next);await txn.put(key,{request,result});
      if(result.ok&&envelope.action.type==='kick')await txn.delete('view:'+envelope.action.playerId);
      if(nextRoom.closedAt===undefined){const due=Math.min(this.expiry(next),this.workerNextAt(Date.now(),nextRoom)),scheduled=await txn.getAlarm();if(due<Number.MAX_SAFE_INTEGER&&(scheduled===null||due<scheduled))await txn.setAlarm(due);}
    });
    this.record=next;
    if(result.ok&&envelope.action.type==='kick'){
      this.snapshots.delete(envelope.action.playerId);
      for(const socket of this.sockets())if(this.attachment(socket)?.playerId===envelope.action.playerId){
        this.send(socket,{type:'room-kicked',code:next.code,message:'你已被房主踢出房间，原席位和准备状态已清除。'});
        const state=this.attachment(socket)!;delete state.playerId;state.authority=false;socket.serializeAttachment(state);socket.close(4403,'已被房主踢出房间');
      }
    }
    return result;
  }
  private async receiveWorker(socket:WebSocket,playerId:string,input:Record<string,unknown>,requestId?:string):Promise<void> {
    if(input.type==='sync'){
      if(!only(input,['type','requestId'])||(input.requestId!==undefined&&!requestId))throw Error('同步请求格式不正确。');
      this.send(socket,{type:'snapshot',room:this.view(playerId),...(requestId?{requestId}:{})});await this.ensureAlarmNoLaterThan(this.workerNextAt(Date.now()));return;
    }
    if(input.type==='events'){
      if(!only(input,['type','requestId','afterId'])||!requestId||!Number.isSafeInteger(input.afterId)||(input.afterId as number)<0)throw Error('公开记录请求格式不正确。');
      this.send(socket,{type:'events',requestId,batch:publicEventBatch(this.workerRoom(),playerId,input.afterId as number)});return;
    }
    if(input.type!=='action')throw Error('服务端权威房间不接受客户端提交骰子、状态或规则结果。');
    if(this.spectator(playerId))throw Error('观战者不能进行比赛操作。');
    if(!only(input,['type','requestId','envelope'])||!requestId)throw Error('操作格式不正确。');
    const envelope=validateActionEnvelope(input.envelope),result=await this.commitWorker(playerId,envelope);
    if(result.ok&&this.record?.serverRoom?.closedAt!==undefined){await this.closePersonal(this.record.serverRoom.closeReason??'dismissed',this.record.serverRoom.closedAt,{hostId:playerId,actionId:envelope.actionId,version:result.version},()=>this.send(socket,{type:'ack',requestId,result}));return;}
    this.send(socket,{type:'ack',requestId,result});
    if(result.ok&&!result.duplicate&&envelope.action.type==='kick'&&!this.cn)this.notify({type:'chat',messages:[this.record!.chat!.messages.at(-1)!],latestId:this.record!.chat!.latestId});
    await this.broadcastWorker();this.notify({type:'roster',meta:this.metadata()});await this.publishDirectory();
  }
  private async tickWorker(now:number):Promise<void> {
    if(!this.record?.serverRoom)return;
    const room=this.workerRoom();
    if(updateContinuation(room,now)||room.version!==this.record.serverRoom.version){
      if(room.closedAt!==undefined){await this.closePersonal('host-away',now);return;}
      this.record={...this.record,serverRoom:room};await this.ctx.storage.put('room',this.record);await this.broadcastWorker();
    }
    if(continuationPaused(room))return;
    if(room.pause||room.game.phase==='paused'||room.game.flags.workerFault)return;
    if(personalRoom(room)&&!room.continuation&&!room.disconnect?.offline&&!room.game.players.some(player=>player.id===room.ownerId&&player.connected))return;
    let immediate:ReturnType<typeof immediateRoomAction>,next:ReturnType<typeof timeoutRoomAction>;
    try{immediate=immediateRoomAction(room,now);next=immediate??(room.deadline!==null&&room.deadline<=now?timeoutRoomAction(room.game):undefined);}
    catch(error){const paused=this.workerFault(room,error,{stage:'schedule'});await this.ctx.storage.put('room',{...this.record,serverRoom:paused,phase:paused.game.phase});this.record={...this.record,serverRoom:paused,phase:paused.game.phase};await this.broadcastWorker();return;}
    if(!next)return;
    const result=await this.commitWorker(next.playerId,{actionId:crypto.randomUUID(),expectedVersion:room.version,action:next.action},!immediate,true);
    if(result.ok||this.record?.serverRoom?.game.flags.workerFault){await this.broadcastWorker();this.notify({type:'roster',meta:this.metadata()});}
  }
  private workerFault(room:import('../shared/types.js').Room,error:unknown,intent:unknown):import('../shared/types.js').Room {
    const paused=structuredClone(room);paused.game.phase='paused';paused.version++;paused.updatedAt=Date.now();paused.deadline=null;
    paused.game.flags.workerFault={at:Date.now(),error:error instanceof Error?error.message:String(error),intent};
    const message='规则后台结算发生异常，本房间已暂停。已保存原始状态、随机种子与待处理事件，未改变积分或指定胜者。';
    paused.game.flags.ruleHold={kind:'worker-error',message};paused.game.logs.push({id:(paused.game.logs.at(-1)?.id??0)+1,type:'engine-paused',text:message,cause:'worker-error'});return paused;
  }
  private async ensureAlarmNoLaterThan(at:number):Promise<void> {
    at=Math.min(at,this.expiry());
    // MAX_SAFE_INTEGER means no gameplay/departure deadline. It is not a date
    // accepted by Durable Objects; the current owner lease alarm stays intact.
    if(at>=Number.MAX_SAFE_INTEGER)return;
    const scheduled=await this.ctx.storage.getAlarm();if(scheduled===null||at<scheduled)await this.ctx.storage.setAlarm(at);
  }
  async fetch(request:Request):Promise<Response>{
    if(new URL(request.url).pathname.startsWith('/security/')){if(this.cn)return json({error:'当前站点已停用安全审计。'},404);return this.run(async()=>{try{return await securityLedgerFetch(this.ctx.storage,this.env,request);}catch{securityAlert();return json({error:SECURITY_UNAVAILABLE},503);}});}
    // Listing waits on room summaries; keep it outside the mutation queue so
    // a room that is currently publishing presence can always complete.
    if(new URL(request.url).pathname==='/directory/list'&&request.method==='GET'){
      try{await this.run(()=>this.scheduleCreationCleanup());return await this.directory(request,'list');}catch{return json({error:'房间列表暂时不可用，请稍后重试。'},503);}
    }
    if(new URL(request.url).pathname==='/directory/reserve'&&request.method==='POST'){
      try{await this.reapCapacity();}catch{return json({error:'房间容量暂时不可用，请稍后重试。'},503);}
    }
    return this.run(async()=>{
      try {
        const parts=new URL(request.url).pathname.split('/'),operation=parts[1],code=parts[2];
        if(operation==='directory'){await this.scheduleCreationCleanup(code==='create-rate');return await this.directory(request,code??'');}
        if(!code||!CODE.test(code))throw new HttpError(400,'房间码格式不正确。');
        if(operation==='moderate'&&request.method==='POST')return await this.moderate(moderationAction(await body(request)));
        if(operation==='creation-result'){
          await this.valid();const prior=await this.ctx.storage.get<RelayJoinReply>('creation-reply');if(!prior)throw new HttpError(404,'原建房结果不存在。');return json({...prior,room:this.view(prior.identity.playerId),meta:this.metadata()},201);
        }
        if(operation==='create'&&request.method==='POST'){
          const input=await body(request);
          if(input.creationRequestId&&this.record?.creationRequestId===input.creationRequestId){const reply=await this.ctx.storage.get<RelayJoinReply>('creation-reply');if(reply)return json(this.cn||this.record.moderation?.names.length?{...reply,room:this.view(reply.identity.playerId),meta:this.metadata()}:reply,201);}
          if(this.closed)return json({error:'房间码已被使用。'},409);
          if(this.record&&this.expiry()>Date.now())return json({error:'房间码已被使用。'},409);
          if(this.record){await this.expire();return json({error:'房间码已被使用。'},409);}
          if(typeof input.creationRequestId==='string'&&this.env.ROOMS){
            // This room's mutation queue prevents a reaper summary from observing
            // an empty room between reservation validation and the durable create.
            const admitted=await this.env.ROOMS.get(this.env.ROOMS.idFromName(DIRECTORY_ID)).fetch('https://room.internal/directory/validate-reservation',{method:'POST',body:JSON.stringify({requestId:input.creationRequestId,code})});
            if(!admitted.ok)return admitted;await admitted.body?.cancel();
          }
          const nickname=name(input.name),fixed=this.cn?assignFixedNickname([],requestedNickname(input.name,input.nicknameId)):undefined,now=Date.now(),secret=token();
          const player:StoredMember={id:crypto.randomUUID(),name:nickname,...fixed,seat:0,tokenHash:await sha256(secret)};
          await appendSecurity(this.env,{kind:'security',operation:'create',outcome:'authorized',roomCode:code,playerId:player.id});
          const mode=(input.mode??'multiplayer') as GameMode;
          const bots:StoredMember[]=Array.from({length:mode==='ai'?(input.aiCount as number??3):0},(_,i)=>({id:crypto.randomUUID(),name:`电脑${i+1}`,seat:i+1,tokenHash:'',isAI:true}));
          for(let i=0;i<bots.length;i++)bots[i]!.name=uniqueNickname(bots[i]!.name,[player,...bots.slice(0,i)].map(person=>person.name));
          if(this.cn)for(let i=0;i<bots.length;i++)Object.assign(bots[i]!,assignFixedNickname([player,...bots.slice(0,i)]));
          const characterPool=(input.characterPool??'original') as CharacterPool;if(!['original','second-wind','mixed','wurstii','all'].includes(characterPool))throw new HttpError(400,'角色牌池无效。');
          const config=validateRoomConfigForPlayers(input.config===undefined?legacyRoomConfig(characterPool,mode==='practice'):validateRoomConfig(input.config),input.maxPlayers as number,mode==='practice');
          const created:RoomRecord={siteEdition:readSiteEdition(this.env.SITE_EDITION,!this.env.SECURITY_TEST_NO_LEDGER),config,configFrozen:false,...(typeof input.creationRequestId==='string'?{creationRequestId:input.creationRequestId}:{}),characterPool,mode,code,authorityId:player.id,adminHostId:player.id,ownerId:player.id,maxPlayers:input.maxPlayers as number,timeoutSeconds:input.timeoutSeconds as number,phase:'lobby',createdAt:now,expiresAt:now,hostLeftAt:now,members:[player,...bots],spectators:[]};
          created.expiresAt=this.expiry(created);
          this.record=created;
          let reply:RelayJoinReply;
          try{
            if(input.authorityMode==='worker'){created.serverRoom=createBrowserRoom(this.metadata(),secureRandomSeed(),now);created.phase=created.serverRoom.game.phase;created.configFrozen=created.serverRoom.configFrozen;}
            reply={identity:{roomCode:code,playerId:player.id,token:secret},room:this.view(player.id),meta:this.metadata()};
            await this.ctx.storage.transaction(async txn=>{await txn.put('room',created);await txn.put('creation-reply',reply);await txn.setAlarm(Math.min(this.expiry(created),this.workerNextAt(now)));});
          }catch(error){this.record=null;throw error;}
          if(created.serverRoom)await this.ensureAlarmNoLaterThan(this.workerNextAt(now));
          await this.publishDirectory();
          return json(reply,201);
        }
        if(operation==='ws'&&request.headers.get('Upgrade')?.toLowerCase()==='websocket'){
          if(this.closed)return this.terminalUpgrade(this.closedNotice());
          if(!this.record||this.expiry()<=Date.now()){
            const expiredAt=this.record?this.expiry():Date.now();if(this.record)await this.expire();
            if(this.closed)return this.terminalUpgrade(this.closedNotice());
            if(!this.record)return this.terminalUpgrade({type:'room-closed',code,closedAt:expiredAt,reason:'expired'},4404,'房间已过期');
          }
          if(this.record.code===code&&this.record.closedAt!==undefined)return this.terminalUpgrade(this.closedNotice());
        }
        const room=await this.valid(operation!=='summary');if(room.code!==code)throw new HttpError(404,'房间不存在。');
        if(operation==='summary'&&request.method==='GET')return json(this.summary());
        if(operation==='resume-status'&&request.method==='POST'){
          const identity=parseIdentity(await body(request)),person=identity?this.participant(identity.playerId):undefined;
          if(!identity||identity.roomCode!==room.code||!person||!constantEqual(person.tokenHash,await sha256(identity.token))||(identity.role!==undefined&&identity.role!==(this.spectator(person.id)?'spectator':'player')))throw new HttpError(401,'返回房间凭据无效。');
          return json({ok:true,ownerId:room.ownerId,mode:room.mode??'multiplayer',phase:room.phase,createdAt:room.createdAt,hostLeftAt:room.hostLeftAt,expiresAt:this.metadata().expiresAt});
        }
        if(operation==='join'&&request.method==='POST'){
          const input=await body(request);
          if(!only(input,['name','nicknameId','role'])||(input.role!==undefined&&input.role!=='player'&&input.role!=='spectator'))throw new HttpError(400,'加入身份格式不正确。');
          const occupied=[...room.members,...(room.spectators??[])],fixed=this.cn?assignFixedNickname(occupied,requestedNickname(input.name,input.nicknameId)):undefined,nickname=fixed?.name??uniqueNickname(name(input.name),occupied.map(person=>person.name)),secret=token();
          await appendSecurity(this.env,{kind:'security',operation:'join',outcome:'authorized',roomCode:code});
          if(room.pendingClose)throw new HttpError(409,'房间正在解散，请等待确认。');
          if(input.role==='spectator'){
            if((room.spectators?.length??0)>=MAX_SPECTATORS)throw new HttpError(409,'观战人数已满。');
            const spectator:StoredSpectator={id:crypto.randomUUID(),name:nickname,...fixed,tokenHash:await sha256(secret)};
            await this.save({...room,spectators:[...(room.spectators??[]),spectator]});this.notify({type:'roster',meta:this.metadata()});
            return json({identity:{roomCode:code,playerId:spectator.id,token:secret,role:'spectator'},room:await this.initialView(spectator.id),meta:this.metadata()} satisfies RelayJoinReply,201);
          }
          if(room.mode==='practice'||room.mode==='ai')throw new HttpError(409,'此对局为自己练习或人机模式。');
          if(room.phase!=='lobby'||room.joiningLockId)throw new HttpError(409,'比赛已经开始或正在开始，席位已锁定。原玩家请使用原浏览器重连。');
          if(!this.computationOnline())throw new HttpError(409,'主持网页暂时离线，请等房主回到游戏后再加入。');
          if(room.members.length>=room.maxPlayers)throw new HttpError(409,'房间已满。');
          const seat=Array.from({length:room.maxPlayers},(_,i)=>i).find(seat=>!room.members.some(member=>member.seat===seat))!;
          const player:StoredMember={id:crypto.randomUUID(),name:nickname,...fixed,seat,tokenHash:await sha256(secret)};
          await this.save({...room,members:[...room.members,player]});this.notify({type:'roster',meta:this.metadata()});
          return json({identity:{roomCode:code,playerId:player.id,token:secret},room:this.view(player.id),meta:this.metadata()} satisfies RelayJoinReply,201);
        }
        if(operation==='leave'&&request.method==='POST'){
          const identity=parseIdentity(await body(request)),person=identity?this.participant(identity.playerId):undefined;
          if(!identity||identity.roomCode!==room.code||!person||!constantEqual(person.tokenHash,await sha256(identity.token))||(identity.role!==undefined&&identity.role!==(this.spectator(person.id)?'spectator':'player')))throw new HttpError(401,'退出凭据无效。');
          const spectator=!!this.spectator(person.id),retainIdentity=!spectator&&(person.id===room.ownerId||(!room.serverRoom&&person.id===room.authorityId)||room.phase!=='lobby'||!!room.joiningLockId||person.id===room.pendingOwnerTransfer?.targetId||person.id===room.pendingOwnerTransfer?.actorId);
          if(!retainIdentity){
            const updated={...room,members:room.members.filter(member=>member.id!==person.id),spectators:(room.spectators??[]).filter(viewer=>viewer.id!==person.id)};
            // Only legacy browser-hosted rooms need the original creator as authority.
            if(updated.serverRoom&&updated.authorityId===person.id)updated.authorityId=updated.adminHostId;
            if(updated.pendingClose?.actorId===person.id)delete updated.pendingClose;
            await this.ctx.storage.transaction(async txn=>{await txn.put('room',updated);await txn.delete('view:'+person.id);});
            this.record=updated;this.snapshots.delete(person.id);
          }
          let wasAuthority=false;
          for(const socket of this.sockets()){
            const state=this.attachment(socket);if(state?.playerId!==person.id)continue;
            wasAuthority ||=!!state.authority;delete state.playerId;state.authority=false;socket.serializeAttachment(state);
            // Explicit leave must not be undone by another tab's automatic
            // reconnect. Credentials retained for players still allow a manual return.
            try{socket.close(4401,'已退出房间');}catch{}
          }
          await this.refreshHostPresence();
          if(this.record?.serverRoom)await this.broadcastWorker();
          this.notify({type:'roster',meta:this.metadata()});if(wasAuthority)this.notify({type:'host-status',online:false});
          await this.publishDirectory();return json({ok:true,retainIdentity});
        }
        if(operation==='ws'&&request.headers.get('Upgrade')?.toLowerCase()==='websocket'){
          const sockets=this.sockets();
          for(const pending of sockets){const state=this.attachment(pending);if(state&&!state.playerId&&state.acceptedAt+AUTH_TIMEOUT_MS<=Date.now())pending.close(4401,'认证超时');}
          if(sockets.filter(s=>!this.attachment(s)?.playerId&&s.readyState===WebSocket.OPEN).length>=8||sockets.length>=48)throw new HttpError(429,'页面连接过多，请关闭多余标签页。');
          const now=Date.now();
          // Persist the authentication deadline before accepting the socket. A
          // quota/storage failure must not leave an unreachable accepted peer.
          await this.ensureAlarmNoLaterThan(now+AUTH_TIMEOUT_MS);
          const pair=new WebSocketPair(),[client,server]=Object.values(pair) as [WebSocket,WebSocket];
          this.ctx.acceptWebSocket(server);server.serializeAttachment({connectionId:crypto.randomUUID(),acceptedAt:now,windowAt:now,count:0,ip:request.headers.get('X-Security-IP')??undefined} satisfies Connection);
          return new Response(null,{status:101,webSocket:client});
        }
        return json({error:'接口不存在。'},404);
      } catch(error){return json({error:error instanceof HttpError?error.message:error instanceof Error&&(error.message===SECURITY_UNAVAILABLE||/SITE_EDITION|前端产物/.test(error.message))?error.message:'中继暂时不可用，请稍后重试。'},error instanceof HttpError?error.status:503);}
    });
  }
  async webSocketMessage(socket:WebSocket,data:string|ArrayBuffer):Promise<void>{
    await this.run(async()=>{
      let requestId:string|undefined;
      try {
        const room=await this.valid(),connection=this.attachment(socket);if(!connection)return;
        if(socket.readyState!==WebSocket.OPEN)return;
        if(typeof data!=='string'){socket.close(4400,'只接受文本消息');return;}
        if(data.length>(connection.authority?HOST_BYTES:CLIENT_BYTES)||new TextEncoder().encode(data).byteLength>(connection.authority?HOST_BYTES:CLIENT_BYTES)){socket.close(4400,'消息过大');return;}
        const now=Date.now();
        if(now-connection.windowAt>10_000){connection.windowAt=now;connection.count=0;}
        if(++connection.count>(connection.authority?1000:60)){socket.close(4429,'消息太频繁');return;}
        socket.serializeAttachment(connection);
        let parsed:unknown;try{parsed=JSON.parse(data);}catch{throw Error('消息格式不正确。');}
        if(!object(parsed))throw Error('消息格式不正确。');
        if(textId(parsed.requestId))requestId=parsed.requestId;
        if(parsed.type==='auth'){
          if(connection.playerId)throw Error('连接已经认证。');
          if(now-connection.acceptedAt>AUTH_TIMEOUT_MS){socket.close(4401,'认证超时');return;}
          if(!only(parsed,['type','identity','authority'])||(parsed.authority!==undefined&&typeof parsed.authority!=='boolean')){socket.close(4401,'认证格式错误');return;}
          const identity=parseIdentity(parsed.identity),member=identity?this.participant(identity.playerId):undefined;
          await appendSecurity(this.env,{kind:'network',operation:'websocket-auth',outcome:'attempt',transport:'worker-websocket',ip:connection.ip});
          if(!identity||identity.roomCode!==room.code||!member||!constantEqual(member.tokenHash,await sha256(identity.token))||(identity.role!==undefined&&identity.role!==(this.spectator(member.id)?'spectator':'player'))){socket.close(4401,'重连凭据无效');return;}
          await appendSecurity(this.env,{kind:'network',operation:'websocket-auth',outcome:'accepted',transport:'worker-websocket',ip:connection.ip,roomCode:room.code,playerId:member.id});
          if(parsed.authority===true&&(room.serverRoom||member.id!==room.authorityId)){socket.close(4401,'只有创建者可主持');return;}
          const own=this.sockets().filter(s=>this.attachment(s)?.playerId===member.id);
          if(own.length>=5&&(!parsed.authority||!own.some(s=>this.attachment(s)?.authority))){socket.close(4429,'同一身份页面过多');return;}
          if(parsed.authority||member.id===room.ownerId){
            // Never acknowledge an authority role whose expiry check could not
            // be persisted (for example, when the Free write quota is spent).
            try{await this.ensureAlarmNoLaterThan(now+AUTHORITY_LEASE_MS);}
            catch{this.send(socket,{type:'error',message:'中继暂时无法维护主持连接，请稍后重试。'});socket.close(1013,'主持租约保存失败');return;}
            if(parsed.authority)connection.authorityLeaseAt=now;
            if(member.id===room.ownerId)connection.hostLeaseAt=now;
          }
          // New valid authority replaces a stale connection left by a refresh/network loss.
          if(parsed.authority)for(const previous of own)if(this.attachment(previous)?.authority){const old=this.attachment(previous)!;old.authority=false;old.playerId=undefined;previous.serializeAttachment(old);previous.close(4409,'主持已在另一页面恢复');}
          connection.playerId=member.id;connection.authority=parsed.authority===true;socket.serializeAttachment(connection);
          await this.refreshHostPresence();
          // Any unconfirmed start belonged to the replaced/disconnected authority session.
          if(connection.authority&&room.joiningLockId){const restored={...room};delete restored.joiningLockId;await this.save(restored);}
          this.send(socket,{type:'auth-ok',meta:this.metadata(),authority:!!connection.authority,authorityOnline:this.computationOnline()});
          this.send(socket,{type:'chat',...chatBatch(this.record?.chat)});
          const snapshot=this.snapshots.get(member.id)??await this.ctx.storage.get<RoomView>('view:'+member.id);
          if(snapshot){this.snapshots.set(member.id,snapshot);this.send(socket,{type:'snapshot',room:this.decorate(snapshot)});}
          this.notify({type:'roster',meta:this.metadata()});this.notify({type:'host-status',online:this.computationOnline()});
          if(this.record?.serverRoom)await this.broadcastWorker();
          await this.publishDirectory();
          // The browser may already have committed close while the relay's
          // tombstone write/ack failed. Replay the exact durable intent so its
          // existing receipt can finish closure without creating a new action.
          if(connection.authority&&this.record?.pendingClose){const pending=this.record.pendingClose;this.send(socket,{type:'request',playerId:pending.actorId,requestId:pending.requestId,operation:'action',envelope:pending.envelope});}
          if(connection.authority&&this.record?.pendingOwnerTransfer){const pending=this.record.pendingOwnerTransfer;this.send(socket,{type:'request',playerId:pending.actorId,requestId:pending.requestIds[0]!,operation:'action',envelope:pending.envelope});}
          if(connection.authority&&this.record?.pendingRematch){const pending=this.record.pendingRematch;this.send(socket,{type:'request',playerId:pending.actorId,requestId:pending.requestIds[0]!,operation:'action',envelope:pending.envelope});}
          if(connection.authority&&this.record?.pendingConfiguration){const pending=this.record.pendingConfiguration;this.send(socket,{type:'request',playerId:pending.actorId,requestId:pending.requestIds[0]!,operation:'action',envelope:pending.envelope});}
          return;
        }
        if(!connection.playerId){socket.close(4401,'请先认证');return;}
        if(!this.participant(connection.playerId)){socket.close(4401,'房间身份已经失效');return;}
        if(this.cn&&(['chat-send','phrase-send','emoji-send','reaction','player-message'].includes(String(parsed.type))||parsed.phraseId!==undefined||parsed.emojiId!==undefined))throw Error(CN_COMMUNICATION_DISABLED);
        if(parsed.type==='chat-send'){
          if(!only(parsed,['type','requestId','clientMessageId','text'])||!requestId)throw Error('聊天消息格式不正确。');
          await this.receiveChat(socket,connection.playerId,requestId,{clientMessageId:parsed.clientMessageId,text:parsed.text});return;
        }
        if(parsed.type==='chat-sync'){
          if(!only(parsed,['type','requestId','afterId'])||(parsed.requestId!==undefined&&!requestId))throw Error('聊天同步格式不正确。');
          this.send(socket,{type:'chat',...chatBatch(room.chat,parsed.afterId===undefined?0:parsed.afterId as number),...(requestId?{requestId}:{})});return;
        }
        if(parsed.type==='rename'){
          if(!only(parsed,['type','requestId','name'])||!requestId)throw Error('改名格式不正确。');
          await this.receiveRename(socket,connection.playerId,requestId,parsed.name);return;
        }
        if(parsed.type==='deliver-events'){
          const currentAuthority=this.authority();
          if(!connection.authority||!currentAuthority||this.attachment(currentAuthority)?.connectionId!==connection.connectionId)throw Error('只有当前主持网页可以发送动画记录。');
          if(!only(parsed,['type','to','requestId','batch','error'])||!textId(parsed.to)||!this.participant(parsed.to)||!requestId)throw Error('动画记录格式不正确。');
          if(parsed.error!==undefined){
            if(parsed.batch!==undefined||!textId(parsed.error,1000))throw Error('动画记录错误格式不正确。');
            for(const target of this.sockets())if(this.attachment(target)?.playerId===parsed.to)this.send(target,{type:'error',requestId,message:this.cn?'无法读取历史游戏记录。':parsed.error});return;
          }
          if(!validatePublicEventBatch(parsed.batch)||new TextEncoder().encode(JSON.stringify(parsed.batch)).byteLength>PUBLIC_EVENT_BATCH_BYTES)throw Error('动画记录格式不正确。');
          if(this.cn)validateCnLegacyDisplay(parsed.batch);
          const batch=this.cn?{...parsed.batch,events:parsed.batch.events.map(redactLegacyEvent)}:room.moderation?.names.length?{...parsed.batch,events:parsed.batch.events.map(event=>event.id<=(room.moderation?.logThrough??0)?{...event,text:'[历史文字记录的昵称已由站长处理]'}:event)}:parsed.batch;
          for(const target of this.sockets())if(this.attachment(target)?.playerId===parsed.to)this.send(target,{type:'events',requestId,batch});
          return;
        }
        if(parsed.type==='deliver'){
          const currentAuthority=this.authority();
          if(!connection.authority||!currentAuthority||this.attachment(currentAuthority)?.connectionId!==connection.connectionId)throw Error('只有当前主持网页可以发送状态。');
          if(!only(parsed,['type','to','room','requestId','result','phase','adminHostId'])||!textId(parsed.to)||!this.participant(parsed.to)||!phase(parsed.phase)||!textId(parsed.adminHostId)||!room.members.some(p=>p.id===parsed.adminHostId))throw Error('主持状态格式不正确。');
          if(parsed.requestId!==undefined&&!textId(parsed.requestId))throw Error('确认编号不正确。');
          if(parsed.result!==undefined&&!actionReply(parsed.result))throw Error('确认格式不正确。');
          if(this.cn&&actionReply(parsed.result)&&parsed.result.error!==undefined)parsed.result.error='游戏操作未完成，请同步后重试。';
          let snapshot:RoomView|undefined;
          if(parsed.room!==undefined){
            if(!object(parsed.room)||parsed.room.code!==room.code||parsed.room.selfId!==parsed.to||parsed.room.phase!==parsed.phase||!Number.isSafeInteger(parsed.room.version)||(parsed.room.version as number)<1||!Array.isArray(parsed.room.players)||parsed.room.players.length>8)throw Error('视图不属于目标玩家或房间。');
            snapshot=this.decorate(parsed.room as unknown as RoomView);
          }
          if(snapshot?.closedAt!==undefined){
            if(!Number.isSafeInteger(snapshot.closedAt)||snapshot.closedAt<0)throw Error('解散时间格式不正确。');
            const pending=room.pendingClose;
            // An initial closed projection during recovery must wait for the
            // replayed receipt. Authority status alone never authorizes close.
            const closeRequestIds=pending?[pending.requestId,...(pending.duplicateRequestIds??[])]:[];
            if(!pending||pending.actorId!==room.adminHostId||parsed.to!==pending.actorId||!closeRequestIds.includes(parsed.requestId as string)||!parsed.result?.ok)return;
            await this.closePersonal('dismissed',snapshot.closedAt,{hostId:pending.actorId,actionId:pending.envelope.actionId,version:parsed.result.version},()=>{
              for(const target of this.sockets())if(this.attachment(target)?.playerId===pending.actorId){
                for(const closeRequestId of closeRequestIds)this.send(target,{type:'ack',requestId:closeRequestId,result:parsed.result as ActionReply});
              }
            });return;
          }
          const releaseAdmission=!!room.joiningLockId&&(parsed.phase!=='lobby'||(parsed.requestId===room.joiningLockId&&parsed.result!==undefined));
          const releaseClose=!!room.pendingClose&&parsed.to===room.pendingClose.actorId&&[room.pendingClose.requestId,...(room.pendingClose.duplicateRequestIds??[])].includes(parsed.requestId as string)&&parsed.result?.ok===false;
          const transfer=room.pendingOwnerTransfer,releaseOwnerTransfer=!!transfer&&parsed.to===transfer.actorId&&transfer.requestIds.includes(parsed.requestId as string)&&parsed.result!==undefined;
          const rematch=room.pendingRematch,releaseRematch=!!rematch&&parsed.to===rematch.actorId&&rematch.requestIds.includes(parsed.requestId as string)&&parsed.result!==undefined;
          const configuration=room.pendingConfiguration,releaseConfiguration=!!configuration&&parsed.to===configuration.actorId&&configuration.requestIds.includes(parsed.requestId as string)&&parsed.result!==undefined;
          if(releaseOwnerTransfer&&parsed.result?.ok&&parsed.result.version!==transfer!.envelope.expectedVersion+1)throw Error('移交确认版本不正确。');
          if(releaseRematch&&parsed.result?.ok&&parsed.result.version!==rematch!.envelope.expectedVersion+1)throw Error('新一局确认版本不正确。');
          if(releaseConfiguration&&parsed.result?.ok&&parsed.result.version!==configuration!.envelope.expectedVersion+1)throw Error('配置确认版本不正确。');
          const metadataChanged=room.phase!==parsed.phase||releaseAdmission||releaseClose||releaseOwnerTransfer||releaseRematch||releaseConfiguration;
          const updated={...room,phase:parsed.phase,configFrozen:parsed.phase!=='lobby'&&parsed.phase!=='finished'};
          if(releaseConfiguration){
            if(parsed.result?.ok){updated.config=configuration!.config;updated.characterPool=legacyPoolForConfig(configuration!.config);updated.configFrozen=false;}
            delete updated.pendingConfiguration;
          }
          if(releaseRematch){
            if(parsed.result?.ok&&parsed.result.version!==undefined&&parsed.result.version>(room.rematchVersion??0)){
              updated.members=updated.members.map(member=>({...member,renameUsed:false}));updated.rematchVersion=parsed.result.version;
            }
            delete updated.pendingRematch;
          }
          // An unrelated stale lobby snapshot must not reopen admission while start is in flight.
          if(releaseAdmission)delete updated.joiningLockId;
          if(releaseClose)delete updated.pendingClose;
          if(releaseOwnerTransfer){
            // A replayed receipt may carry today's admin projection but the
            // original action's version. Apply each ownership change only once.
            if(parsed.result?.ok&&parsed.result.version!==undefined&&parsed.result.version>(room.ownerTransferVersion??0)){
              updated.ownerId=transfer!.targetId;updated.adminHostId=transfer!.targetId;updated.ownerTransferVersion=parsed.result.version;
              if(this.online(updated.ownerId))delete updated.hostLeftAt;else updated.hostLeftAt=Date.now();
            }
            delete updated.pendingOwnerTransfer;
            if(snapshot)snapshot={...snapshot,hostId:updated.adminHostId,ownerId:updated.ownerId,hostLeftAt:updated.hostLeftAt,expiresAt:updated.hostLeftAt===undefined?undefined:roomExpiry(updated)};
          }
          const previous=snapshot?this.snapshots.get(parsed.to):undefined;
          const snapshotChanged=!!snapshot&&(!previous||JSON.stringify(previous)!==JSON.stringify(snapshot));
          if(metadataChanged||snapshotChanged)await this.ctx.storage.transaction(async txn=>{
            if(metadataChanged)await txn.put('room',updated);
            if(snapshotChanged)await txn.put('view:'+parsed.to,snapshot!);
          });
          if(metadataChanged)this.record=updated;
          if(releaseOwnerTransfer){await this.refreshHostPresence();await this.ensureAlarmNoLaterThan(Date.now()+AUTHORITY_LEASE_MS);}
          if(snapshot)this.snapshots.set(parsed.to,snapshot);
          for(const target of this.sockets())if(this.attachment(target)?.playerId===parsed.to){
            if(snapshot)this.send(target,{type:'snapshot',room:this.decorate(snapshot),...(parsed.requestId?{requestId:parsed.requestId as string}:{})});
            if(parsed.requestId&&parsed.result){
              const replies=releaseClose?[room.pendingClose!.requestId,...(room.pendingClose!.duplicateRequestIds??[])]:[parsed.requestId as string];
              for(const replyId of replies)this.send(target,{type:'ack',requestId:replyId,result:parsed.result as ActionReply});
            }
          }
          if(metadataChanged||room.adminHostId!==parsed.adminHostId){this.notify({type:'roster',meta:this.metadata()});await this.publishDirectory();}
          return;
        }
        if(room.serverRoom){await this.receiveWorker(socket,connection.playerId,parsed,requestId);return;}
        // Personal-room dismissal is a server operation. It remains available
        // from another owner tab even while the browser computing the game is offline.
        if(personalRoom(room)&&parsed.type==='action'&&object(parsed.envelope)&&object(parsed.envelope.action)&&parsed.envelope.action.type==='close'){
          if(!only(parsed,['type','requestId','envelope'])||!requestId||!actionEnvelope(parsed.envelope))throw Error('操作格式不正确。');
          if(connection.playerId!==room.adminHostId)throw Error('只有当前管理房主能解散房间。');
          const envelope=parsed.envelope,version=Math.max(...[...this.snapshots.values()].map(view=>view.version),1)+1;
          await this.closePersonal('dismissed',Date.now(),{hostId:connection.playerId,actionId:envelope.actionId,version},()=>this.send(socket,{type:'ack',requestId:requestId!,result:{ok:true,version}}));return;
        }
        const host=this.authority();
        if(!host){this.send(socket,{type:'host-status',online:false});throw Error('主持网页离线，游戏已暂停。请等待房主回来。');}
        if(parsed.type==='events'){
          if(!only(parsed,['type','requestId','afterId'])||!requestId||!Number.isSafeInteger(parsed.afterId)||(parsed.afterId as number)<0)throw Error('动画记录请求格式不正确。');
          this.send(host,{type:'request',playerId:connection.playerId,requestId,operation:'events',afterId:parsed.afterId as number});return;
        }
        if(parsed.type==='sync'){
          if(!only(parsed,['type','requestId'])||(parsed.requestId!==undefined&&!textId(parsed.requestId)))throw Error('同步请求格式不正确。');
          if(room.pendingClose){
            const pending=room.pendingClose;
            this.send(host,{type:'request',playerId:pending.actorId,requestId:pending.requestId,operation:'action',envelope:pending.envelope});return;
          }
          if(room.pendingOwnerTransfer){const pending=room.pendingOwnerTransfer;this.send(host,{type:'request',playerId:pending.actorId,requestId:pending.requestIds[0]!,operation:'action',envelope:pending.envelope});return;}
          if(room.pendingRematch){const pending=room.pendingRematch;this.send(host,{type:'request',playerId:pending.actorId,requestId:pending.requestIds[0]!,operation:'action',envelope:pending.envelope});return;}
          if(room.pendingConfiguration){const pending=room.pendingConfiguration;this.send(host,{type:'request',playerId:pending.actorId,requestId:pending.requestIds[0]!,operation:'action',envelope:pending.envelope});return;}
          this.send(host,{type:'request',playerId:connection.playerId,requestId:requestId??crypto.randomUUID(),operation:'sync'});return;
        }
        if(parsed.type==='action'){
          if(this.spectator(connection.playerId))throw Error('观战者不能进行比赛操作。');
          if(!only(parsed,['type','requestId','envelope'])||!requestId||!actionEnvelope(parsed.envelope))throw Error('操作格式不正确。');
          if(room.pendingClose&&parsed.envelope.action.type!=='close')throw Error('房间正在解散，请等待确认。');
          if(parsed.envelope.action.type==='configure'){
            if(connection.playerId!==room.adminHostId)throw Error('只有房主能修改角色包与玩法。');
            if((room.phase!=='lobby'&&room.phase!=='finished')||room.joiningLockId)throw Error('本局已经开始，角色包与玩法已冻结。');
            const pending=room.pendingConfiguration;
            if(pending&&(pending.actorId!==connection.playerId||pending.actionId!==parsed.envelope.actionId||JSON.stringify(pending.config)!==JSON.stringify(parsed.envelope.action.config)))throw Error('配置正在确认，请等待结果。');
            const requestIds=[...new Set([...(pending?.requestIds??[]),requestId])];if(requestIds.length>8)throw Error('配置正在确认，请等待结果。');
            await this.save({...room,pendingConfiguration:{actorId:connection.playerId,actionId:parsed.envelope.actionId,requestIds,envelope:parsed.envelope,config:validateRoomConfig(parsed.envelope.action.config)}});
          }else if(room.pendingConfiguration)throw Error('角色包配置正在确认，请稍后重试。');
          if(parsed.envelope.action.type==='rematch'){
            if(connection.playerId!==room.adminHostId)throw Error('终局后由房主再来一局。');
            const pending=room.pendingRematch;
            if(pending&&(pending.actorId!==connection.playerId||pending.actionId!==parsed.envelope.actionId||pending.envelope.expectedVersion!==parsed.envelope.expectedVersion))throw Error('新一局正在开始，请等待确认。');
            const requestIds=[...new Set([...(pending?.requestIds??[]),requestId])];if(requestIds.length>8)throw Error('新一局正在确认，请等待结果。');
            await this.save({...room,pendingRematch:{actorId:connection.playerId,actionId:parsed.envelope.actionId,requestIds,envelope:parsed.envelope}});
          }
          if(parsed.envelope.action.type==='transfer'){
            const targetId=parsed.envelope.action.playerId,target=room.members.find(person=>person.id===targetId);
            if(connection.playerId!==room.adminHostId)throw Error('只有当前管理房主能移交房间。');
            if(!target||target.isAI||!this.sockets().some(candidate=>{const state=this.attachment(candidate);return !!state&&state.playerId===targetId&&this.hostDeadline(candidate,state)>Date.now();}))throw Error('请选择在线玩家。');
            const pending=room.pendingOwnerTransfer;
            if(pending&&(pending.actorId!==connection.playerId||pending.actionId!==parsed.envelope.actionId||pending.targetId!==targetId||pending.envelope.expectedVersion!==parsed.envelope.expectedVersion))throw Error('房主管理权正在移交，请等待确认。');
            const requestIds=[...new Set([...(pending?.requestIds??[]),requestId])];if(requestIds.length>8)throw Error('移交请求正在确认，请等待结果。');
            await this.save({...room,pendingOwnerTransfer:{actorId:connection.playerId,targetId,actionId:parsed.envelope.actionId,requestIds,envelope:parsed.envelope}});
          }
          if(parsed.envelope.action.type==='close'){
            if(connection.playerId!==room.adminHostId)throw Error('只有当前管理房主能解散房间。');
            if(room.pendingClose&&(room.pendingClose.actorId!==connection.playerId||room.pendingClose.envelope.actionId!==parsed.envelope.actionId))throw Error('房间正在解散，请等待确认。');
            if(room.pendingClose){
              const aliases=room.pendingClose.duplicateRequestIds??[];
              if(requestId!==room.pendingClose.requestId&&!aliases.includes(requestId)){
                if(aliases.length>=8)throw Error('解散请求正在确认，请等待结果或重新连接。');
                await this.save({...room,pendingClose:{...room.pendingClose,duplicateRequestIds:[...aliases,requestId]}});
              }
            } else await this.save({...room,pendingClose:{actorId:connection.playerId,requestId,envelope:parsed.envelope}});
          } else if(room.pendingClose)throw Error('房间正在解散，请等待确认。');
          if(parsed.envelope.action.type==='start'&&room.phase==='lobby'&&connection.playerId===room.adminHostId){
            if(room.joiningLockId&&room.joiningLockId!==requestId)throw Error('比赛正在开始，请等待结果。');
            await this.save({...room,joiningLockId:requestId});
          }
          this.send(host,{type:'request',playerId:connection.playerId,requestId,operation:'action',envelope:parsed.envelope});return;
        }
        throw Error('不支持的消息类型。');
      } catch(error){
        if(error instanceof HttpError&&error.status===410){if(socket.readyState===WebSocket.OPEN){this.send(socket,this.closedNotice());socket.close(4410,ROOM_CLOSED_MESSAGE);}return;}
        this.send(socket,{type:'error',message:error instanceof HttpError?error.message:error instanceof Error?error.message:'消息处理失败，请重试。',...(requestId?{requestId}:{})});if(error instanceof HttpError&&error.status===404)try{socket.close(4404,'房间已失效');}catch{}
      }
    });
  }
  async webSocketClose(socket:WebSocket,code:number,reason:string,wasClean:boolean):Promise<void>{
    await this.run(async()=>{
      const state=this.attachment(socket),wasMember=!!state?.playerId,wasAuthority=!!state?.authority;
      if(state){delete state.playerId;state.authority=false;try{socket.serializeAttachment(state);}catch{}}
      try{socket.close(code,reason);}catch{}
      if(this.record&&this.expiry()<=Date.now()){await this.expire();return;}
      await this.refreshHostPresence();
      if(wasMember&&this.record?.closedAt===undefined&&this.record){if(this.record.serverRoom)await this.broadcastWorker();this.notify({type:'roster',meta:this.metadata()});if(wasAuthority)this.notify({type:'host-status',online:this.computationOnline()});await this.publishDirectory();}
    });
  }
  async webSocketError(socket:WebSocket):Promise<void>{await this.webSocketClose(socket,1011,'连接中断',false);}
  private async expire(updateDirectory=true):Promise<void>{
    if(!this.record)return;
    if(this.record.serverRoom){
      const room=this.workerRoom(),now=Date.now();
      const changed=updateContinuation(room,now);
      if(offerContinuation(room,now)||(changed&&room.closedAt===undefined&&roomExpiry(room)>now)){
        this.record={...this.record,serverRoom:room};await this.ctx.storage.put('room',this.record);
        await this.broadcastWorker();await this.ctx.storage.setAlarm(this.expiry());if(updateDirectory)await this.publishDirectory();return;
      }
    }
    await this.closePersonal(this.record.closedAt===undefined?'host-away':'dismissed',this.record.closedAt??this.expiry(),{},undefined,updateDirectory);return;
  }
  private async closePersonal(reason:RoomCloseReason,closedAt:number,receipt:Partial<RoomClosure>={},acknowledge?:()=>void,updateDirectory=true,alreadyRecorded=false):Promise<void>{
    if(this.closed){acknowledge?.();return;}
    const room=this.record;if(!room)return;
    if(!alreadyRecorded)await appendSecurity(this.env,{kind:'security',operation:'room-close',outcome:reason,roomCode:room.code});
    const closure:RoomClosure={code:room.code,closedAt,reason,...receipt};
    if(alreadyRecorded){
      // The independent ledger already committed this final decision. Even if
      // room cleanup fails, no socket or cached view may continue publishing.
      this.closed=closure;this.snapshots.clear();this.stopClosedConnections();
      try{await this.ctx.storage.transaction(async txn=>{const keys=[...(await txn.list({prefix:''})).keys()];if(keys.length)await txn.delete(keys);await txn.put('closed',closure);await txn.deleteAlarm();});}catch{console.error('MODERATION_CLOSE_ROOM_SAVE_FAILED: independent ledger forbids reopening.');}
      acknowledge?.();this.record={...room,closedAt};if(updateDirectory)await this.publishDirectory();this.record=null;return;
    }
    // Keep only a small tombstone. No private views, authority intents, AI
    // work or timers survive closure, including after an object restart.
    await this.ctx.storage.transaction(async txn=>{const keys=[...(await txn.list({prefix:''})).keys()];if(keys.length)await txn.delete(keys);await txn.put('closed',closure);await txn.deleteAlarm();});
    this.closed=closure;this.snapshots.clear();
    acknowledge?.();this.stopClosedConnections();
    this.record={...room,closedAt};if(updateDirectory)await this.publishDirectory();this.record=null;
  }
  async alarm():Promise<void>{
    await this.run(async()=>{
      if(await this.ctx.storage.get('security-meta')){if(this.cn){await this.ctx.storage.deleteAlarm();return;}await securityLedgerCleanup(this.ctx.storage);return;}
      if(!this.record){if(!this.closed)await this.cleanupCreations();return;}
      const now=Date.now();if(this.expiry()<=now){await this.expire();return;}
      if(this.record.closedAt!==undefined){this.stopClosedConnections();await this.ctx.storage.setAlarm(this.expiry());return;}
      let next=this.expiry(),lastHostDeadline=0,ownerRetired=false;
      for(const socket of this.sockets()){
        const state=this.attachment(socket);if(!state)continue;
        if(state.playerId===this.record.ownerId){
          const deadline=this.hostDeadline(socket,state);lastHostDeadline=Math.max(lastHostDeadline,deadline);
          if(deadline<=now){ownerRetired=true;if(state.authority)this.retireAuthority(socket,4408,'房主网页心跳已超时，等待重连');else{delete state.playerId;socket.serializeAttachment(state);socket.close(4408,'房主网页心跳已超时，等待重连');}continue;}
          next=Math.min(next,deadline);
        }
        if(state.authority){
          const deadline=this.authorityDeadline(socket,state);
          if(deadline<=now)this.retireAuthority(socket,4408,'主持网页心跳已超时，等待重连');
          else next=Math.min(next,deadline);
        } else if(!state.playerId){
          const deadline=state.acceptedAt+AUTH_TIMEOUT_MS;
          if(deadline<=now)socket.close(4401,'认证超时');else next=Math.min(next,deadline);
        }
      }
      await this.refreshHostPresence(lastHostDeadline||now);
      if(ownerRetired){this.notify({type:'roster',meta:this.metadata()});this.notify({type:'host-status',online:this.computationOnline()});}
      if(this.record&&this.expiry()<=now){await this.expire();return;}
      if(this.record?.serverRoom)await this.tickWorker(now);
      if(!this.record)return;
      next=Math.min(next,this.expiry(),this.workerNextAt(now));
      try{if(next===Number.MAX_SAFE_INTEGER)await this.ctx.storage.deleteAlarm();else await this.ctx.storage.setAlarm(next);}
      catch(error){
        const host=this.sockets().find(socket=>this.attachment(socket)?.authority);
        if(host)this.retireAuthority(host,1013,'中继无法维护主持租约，请稍后重连');
        throw error; // Let the platform retry cleanup; no unguarded authority remains.
      }
      await this.publishDirectory();
    });
  }
}
