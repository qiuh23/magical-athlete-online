import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { syncBackends } from './deploy/sync-backends.mjs';
import { writeBuildInfo } from './build-info.mjs';
import './review-build-guard.mjs';
const run=(script,args,siteEdition)=>{
 const result=spawnSync(process.execPath,[resolve(script),...args],{env:{...process.env,SITE_EDITION:siteEdition},stdio:'inherit',windowsHide:true});
 if(result.error)throw result.error;if(result.status!==0)throw Error(`Build failed: ${script}`);
};
async function verifyChatArtifacts(directory, enabled) {
  const files = (await readdir(directory, {recursive:true})).filter(file => /\.(?:css|js|html)$/.test(file));
  const contents = (await Promise.all(files.map(file => readFile(resolve(directory,file),'utf8')))).join('\n');
  const markers = ['chat-send','chat-sync','chat-toggle','room-chat-panel','chat-notice-region','room-community','聊天'];
  const found = markers.filter(token => contents.includes(token));
  if (enabled ? found.length !== markers.length : found.length !== 0) {
    throw Error(directory + ' has unexpected chat markers: ' + found.join(', '));
  }
  console.log(directory + ' chat markers: ' + found.length + '/' + markers.length);
}
await syncBackends(false,'cn');
run('node_modules/vite/bin/vite.js',['build'],'cn');
await writeFile('dist/client/site-edition.json',JSON.stringify({siteEdition:'cn'}));
await writeBuildInfo('dist/client');
await verifyChatArtifacts('dist/client',false);
run('node_modules/typescript/bin/tsc',['-p','tsconfig.server.json'],'cn');
run('scripts/build-browser.mjs',[],'global');
await verifyChatArtifacts('dist/browser',true);
// Keep the tracked development registry deterministic after both products.
await syncBackends(false,'global');
