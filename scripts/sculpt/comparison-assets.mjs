// Bridge the project's React SVG drawings and meshopt-compressed GLBs to Blender.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require = createRequire(path.resolve(process.env.SCULPT_NODE_MODULES ?? '.tools/sculpt/node_modules', '__resolve__.cjs'));
const load = name => import(pathToFileURL(require.resolve(name)).href);
const sharp = require('sharp');
const stage = 'tmp/sculpt-stage';
const out = path.join(stage,'comparison');
const [mode, work, quality, sheetName, ...selection] = process.argv.slice(2);
const installed = selection.includes('--installed');
const ids = selection.filter(id => id !== '--installed');
const suffix = quality === 'economy' ? '-economy' : '';
const cell = 240;
const rowHeight = 350;
const width = cell * 6;
const registry = JSON.parse(await fs.readFile('scripts/sculpt/character-registry.json'));

async function prepare() {
  const {NodeIO} = await load('@gltf-transform/core');
  const {ALL_EXTENSIONS} = await load('@gltf-transform/extensions');
  const {dequantize, prune, unpartition} = await load('@gltf-transform/functions');
  const {MeshoptDecoder} = await load('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
  for (const id of ids) {
    const entry = registry.find(r => r.id === id);
    let portrait;
    if (!installed && entry.edition === 'original') {
      const {Avatar} = await import('../../src/client/avatars.tsx');
      portrait = renderToStaticMarkup(createElement(Avatar, {id})).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" ');
      await fs.mkdir(path.join(stage,'avatars'), {recursive:true});
      await fs.writeFile(path.join(stage,'avatars',id + '.svg'), portrait);
    } else {
      portrait = await fs.readFile(path.join('public/avatars',entry.edition,id + '.svg'));
    }
    await sharp(Buffer.from(portrait), {density:180}).resize(210,210).extend({top:15,bottom:15,left:15,right:15,background:'#fff9eb'}).flatten({background:'#fff9eb'}).png().toFile(path.join(work,id + '-portrait.png'));
    const bundled = installed && entry.edition === 'original' && id !== 'banana';
    const model = !installed ? path.join(stage, id + suffix + '.glb')
      : bundled ? `public/models/toy-racers${suffix}.glb`
        : `public/models/${id === 'banana' ? 'banana' : entry.edition}/${id}${suffix}.glb`;
    const doc = await io.read(model);
    if (bundled) {
      for (const scene of doc.getRoot().listScenes()) {
        for (const root of scene.listChildren()) {
          if (root.getName() === 'toy_' + id) continue;
          const nodes = [];
          root.traverse(node => nodes.push(node));
          for (const node of nodes.reverse()) node.dispose();
        }
      }
      for (const clip of doc.getRoot().listAnimations()) {
        if (clip.getName().startsWith(id + '-')) continue;
        for (const channel of clip.listChannels()) channel.dispose();
        for (const sampler of clip.listSamplers()) sampler.dispose();
        clip.dispose();
      }
      await doc.transform(prune({keepAttributes:true}), unpartition());
    }
    doc.disposeExtension('EXT_meshopt_compression');
    await doc.transform(dequantize());
    await io.write(path.join(work,id + '.glb'), doc);
  }
}

async function sheet(files, output) {
  const layers = files.map((input,index) => ({input, left:0, top:rowHeight*index}));
  await sharp({create:{width,height:rowHeight*files.length,channels:3,background:'#fff9eb'}})
    .composite(layers).png().toFile(path.join(out,output));
}

async function compose() {
  const report = JSON.parse(await fs.readFile(path.join(work,'metrics.json')));
  const columns = ['Card portrait','Front','Three-quarter','Side','Back','Top-down mini'];
  const rows = [];
  for (const id of ids) {
    const metric = report.find(row=>row.id===id);
    const m = metric[quality];
    const labels = columns.map((label,i)=>`<text x="${i*cell+15}" y="64" font-size="15">${label}</text>`).join('');
    const title = id.replaceAll('-',' ');
    const footer = `Full  ${metric.full.triangles} tris     /     Economy  ${metric.economy.triangles} tris     /     Reduction  ${(metric.reduction*100).toFixed(2)}%     /     Height  ${m.size[1].toFixed(5)}     /     minY  ${m.minY.toFixed(7)}     /     Material tiers  0.0 · 0.5 · 1.0`;
    const board = Buffer.from(`<svg width="${width}" height="${rowHeight}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#f2eee5"/><rect width="100%" height="39" fill="#24353b"/>
      <g font-family="Helvetica, sans-serif"><text x="15" y="27" font-size="22" font-weight="bold" fill="#fff9eb">${title}</text>
      <text x="${width-15}" y="26" text-anchor="end" font-size="16" fill="#e8e0d0">${metric.edition.toUpperCase()}  /  ${quality.toUpperCase()}</text>
      <g fill="#35464a">${labels}<text x="15" y="337" font-size="16">${footer}</text></g></g></svg>`);
    const layers = ['portrait','front','quarter','side','back','top'].map((view,i)=>({
      input:path.join(work,id+'-'+view+'.png'), left:cell*i, top:74,
    }));
    const file = path.join(out,id+suffix+'-compare.png');
    await sharp(board).composite(layers).png().toFile(file);
    rows.push(file);
  }
  if (sheetName === 'samples-sheet') await sheet(rows, sheetName+'-'+quality+'.png');
}

async function composeSheet() {
  const rows = ids.map(id=>path.join(out,id+suffix+'-compare.png'));
  const both = ids.flatMap(id=>['','-economy'].map(s=>path.join(out,id+s+'-compare.png')));
  const allReady = (await Promise.all(both.map(p=>fs.access(p).then(()=>true,()=>false)))).every(Boolean);
  await sheet(allReady ? both : rows, sheetName+'.png');
}
if (mode === 'prepare') await prepare();
else if (mode === 'compose') await compose();
else if (mode === 'sheet') await composeSheet();
else throw Error('Unknown comparison operation ' + mode);
