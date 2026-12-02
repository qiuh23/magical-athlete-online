import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readdirSync,readFileSync,realpathSync,rmSync,symlinkSync,utimesSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const {validateRequest,releaseName,rollbackDestinationCommit,pruneReleases}=await import(new URL('../scripts/deploy/ci-install.mjs',import.meta.url).href);
const request={target:'preview',commit:'a'.repeat(40),runId:123,artifactUrl:'https://productionresultssa0.blob.core.windows.net/actions-results/artifact.zip?sig=temporary',artifactSha256:'b'.repeat(64),prNumber:23};
const encode=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64');
const python=process.platform==='win32'?'python':'python3';

test('release cleanup keeps current, previous and the newest extra directory by mtime',async t=>{
  const base=realpathSync(mkdtempSync(join(tmpdir(),'athlete-release-prune-')));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const releases=join(base,'releases');mkdirSync(releases);
  const current='a'.repeat(40),previous='b'.repeat(40),extra=releaseName('c'.repeat(40),1),obsolete='f'.repeat(40);
  const unknown='d'.repeat(40)+'-01',linked='e'.repeat(40),file='0'.repeat(40);
  for(const [index,name] of [current,previous,obsolete,extra,unknown].entries()){
    const path=join(releases,name);mkdirSync(path);utimesSync(path,index+1,index+1);
  }
  const data=join(base,'private-data');mkdirSync(data);writeFileSync(join(data,'rooms.sqlite'),'keep');
  symlinkSync(data,join(releases,linked),'junction');
  symlinkSync(data,join(releases,obsolete,'linked-data'),'junction');
  utimesSync(join(releases,obsolete),3,3);
  symlinkSync(join(releases,current),join(base,'current'),'junction');
  symlinkSync(join(releases,previous),join(base,'previous'),'junction');
  writeFileSync(join(releases,file),'keep');
  await pruneReleases(base);
  await pruneReleases(base);
  assert.deepEqual(readdirSync(releases).sort(),[current,previous,extra,unknown,linked,file].sort());
  assert.equal(readFileSync(join(data,'rooms.sqlite'),'utf8'),'keep');
});

test('release cleanup accepts an absent previous pointer and stops on an unsafe one',async t=>{
  const base=realpathSync(mkdtempSync(join(tmpdir(),'athlete-release-prune-')));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const releases=join(base,'releases');mkdirSync(releases);
  const current='a'.repeat(40),older='b'.repeat(40),newer='c'.repeat(40);
  for(const [index,name] of [current,older,newer].entries()){
    const path=join(releases,name);mkdirSync(path);utimesSync(path,index+1,index+1);
  }
  symlinkSync(join(releases,current),join(base,'current'),'junction');
  symlinkSync(base,join(base,'previous'),'junction');
  await assert.rejects(pruneReleases(base),/Unexpected rollback destination/);
  assert.deepEqual(readdirSync(releases).sort(),[current,older,newer]);
  rmSync(join(base,'previous'));
  await pruneReleases(base);
  assert.deepEqual(readdirSync(releases).sort(),[current,newer]);
});

test('preview deploy identity cannot promote an artifact to production or invoke unexpected fields',()=>{
  assert.equal(validateRequest(encode(request),'athlete-preview-deploy').target,'preview');
  assert.equal(validateRequest(encode({...request,target:'production',prNumber:0}),'athlete-deploy').target,'production');
  assert.throws(()=>validateRequest(encode({...request,target:'production',prNumber:0}),'athlete-preview-deploy'));
  assert.throws(()=>validateRequest(encode(request),'athlete-deploy'));
  assert.throws(()=>validateRequest(encode({...request,command:'touch /root/unsafe'}),'athlete-preview-deploy'));
  assert.throws(()=>validateRequest(encode(request),'root'));
});

test('installer accepts only signed GitHub Actions result storage with exact artifact metadata',()=>{
  for(const artifactUrl of ['http://productionresultssa0.blob.core.windows.net/x','https://attacker.example/x','https://productionresultssa0.blob.core.windows.net.attacker.example/x','https://user:password@productionresultssa0.blob.core.windows.net/x','https://productionresultssa0.blob.core.windows.net:444/x'])assert.throws(()=>validateRequest(encode({...request,artifactUrl}),'athlete-preview-deploy'));
  for(const change of [{commit:'main'},{commit:'A'.repeat(40)},{runId:0},{prNumber:0},{artifactSha256:'bad'}])assert.throws(()=>validateRequest(encode({...request,...change}),'athlete-preview-deploy'));
  assert.throws(()=>validateRequest('not encoded!','athlete-preview-deploy'));
});

test('rollback requests bind the same operating-system identity and exact workflow attempt',()=>{
  const rollback={action:'rollback',target:'preview',commit:request.commit,runId:request.runId};
  assert.equal(validateRequest(encode(rollback),'athlete-preview-deploy').action,'rollback');
  assert.throws(()=>validateRequest(encode({...rollback,target:'production'}),'athlete-preview-deploy'));
  assert.throws(()=>validateRequest(encode({...rollback,artifactUrl:request.artifactUrl}),'athlete-preview-deploy'));
  assert.throws(()=>validateRequest(encode({...rollback,action:'shell'}),'athlete-preview-deploy'));
});

test('same-source workflow builds have independent release directories and retain manual compatibility',()=>{
  const commit=request.commit,base=join(tmpdir(),'athlete-release-builds');
  const earlier=join(base,'releases',releaseName(commit,123));
  const next=join(base,'releases',releaseName(commit,124));
  assert.notEqual(earlier,next);
  assert.equal(releaseName(commit),commit);
  assert.equal(releaseName(commit,''),commit);
  assert.equal(releaseName(commit,'123'),releaseName(commit,123));
  for(const buildId of ['../123','123/other','00123','0',0,-1,1.5,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>releaseName(commit,buildId));
  assert.throws(()=>releaseName('../'+commit,123));
});

test('rollback recognizes only a direct validated previous release and records its source commit',()=>{
  const commit=request.commit,base=join(tmpdir(),'athlete-release-builds');
  assert.equal(rollbackDestinationCommit(join(base,'releases',releaseName(commit,123)),base),commit);
  assert.equal(rollbackDestinationCommit(join(base,'releases',commit),base),commit);
  for(const path of [join(base,'outside',commit),join(base,'releases',commit,'nested'),join(base,'releases',`${commit}-0`),join(base,'releases',`${commit}-123-other`),join(base,'releases',`${commit}-9007199254740992`)])assert.throws(()=>rollbackDestinationCommit(path,base));
});

test('release extraction rejects parent traversal, external symlinks and unexpected root files',()=>{
  const work=mkdtempSync(join(tmpdir(),'athlete-release-extraction-'));
  const extractor=fileURLToPath(new URL('../scripts/deploy/extract-release.py',import.meta.url));
  try{
    const create=join(work,'create.py');
    writeFileSync(create,`import io,sys,tarfile\nwith tarfile.open(sys.argv[1], 'w:gz') as out:\n name=sys.argv[2]\n item=tarfile.TarInfo(name)\n if name=='node_modules/escape':\n  item.type=tarfile.SYMTYPE\n  item.linkname='/tmp/outside-release'\n  out.addfile(item)\n else:\n  item.size=2\n  out.addfile(item,io.BytesIO(b'ok'))\n`);
    const valid=join(work,'valid.tar.gz');
    execFileSync(python,[create,valid,'dist/client/index.html']);
    execFileSync(python,[extractor,valid,join(work,'release')]);
    assert.equal(readFileSync(join(work,'release','dist','client','index.html'),'utf8'),'ok');
    for(const name of ['../outside','root-owned-command.sh','node_modules/escape']){
      const archive=join(work,'invalid.tar.gz');
      execFileSync(python,[create,archive,name]);
      assert.throws(()=>execFileSync(python,[extractor,archive,join(work,'release')],{stdio:'pipe'}));
    }
  }finally{rmSync(work,{recursive:true,force:true});}
});

const {downloadArtifact}=await import(new URL('../scripts/deploy/ci-install.mjs',import.meta.url).href);
const {createHash}=await import('node:crypto');
test('artifact download retries a broken body from zero and verifies the complete SHA',async()=>{
  const work=mkdtempSync(join(tmpdir(),'athlete-download-retry-'));
  const bytes=Buffer.from('complete checked release'),artifactSha256=createHash('sha256').update(bytes).digest('hex');
  const progress:string[]=[];let calls=0;
  try{
    const zip=join(work,'artifact.zip');
    await downloadArtifact({...request,artifactSha256},zip,{sleep:async()=>{},progress:(line:string)=>progress.push(line),fetchImpl:async()=>{
      calls++;
      if(calls===1)return new Response(new ReadableStream({start(controller){controller.enqueue(Buffer.from('partial release'));controller.error(Error('secret signed URL'));}}));
      return new Response(bytes);
    }});
    assert.equal(calls,2);assert.deepEqual(readFileSync(zip),bytes);
    assert.ok(progress.some(line=>line==='Deployment stage: download-start attempt=2'));
    assert.ok(progress.every(line=>!line.includes('secret')&&!line.includes(request.artifactUrl)));
  }finally{rmSync(work,{recursive:true,force:true});}
});

test('artifact permissions, size and digest failures never retry or activate a release',async()=>{
  const work=mkdtempSync(join(tmpdir(),'athlete-download-denial-'));
  try{
    for(const response of [()=>new Response('denied',{status:403}),()=>new Response('wrong digest'),()=>new Response('x',{headers:{'content-length':String(513*1024*1024)}})]){
      let calls=0;
      await assert.rejects(()=>downloadArtifact(request,join(work,'artifact.zip'),{sleep:async()=>{},progress:()=>{},fetchImpl:async()=>{calls++;return response();}}),/no release was activated/);
      assert.equal(calls,1);
    }
  }finally{rmSync(work,{recursive:true,force:true});}
});

test('stalled transfers abort within their idle budget and exhaust bounded retries without leaking URLs',async()=>{
  const work=mkdtempSync(join(tmpdir(),'athlete-download-stall-'));
  let calls=0,aborted=0;
  try{
    await assert.rejects(()=>downloadArtifact(request,join(work,'artifact.zip'),{maxAttempts:2,idleTimeoutMs:10,attemptTimeoutMs:100,sleep:async()=>{},progress:()=>{},fetchImpl:async(_url:string,{signal}:{signal:AbortSignal})=>{
      calls++;
      return new Response(new ReadableStream({start(controller){signal.addEventListener('abort',()=>{aborted++;controller.error(Error(request.artifactUrl));});}}));
    }}),/idle-timeout; attempt 2\/2/);
    assert.equal(calls,2);assert.equal(aborted,2);
  }finally{rmSync(work,{recursive:true,force:true});}
});
