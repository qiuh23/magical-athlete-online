import { readFile, readdir, writeFile } from 'node:fs/promises';
const inventories = {};
for (const pack of ['extra-mile', 'leaf']) {
  const folder = `assets/blender/${pack}`;
  const models = await Promise.all((await readdir(folder)).filter(file => file.endsWith('.json')).sort().map(async file => JSON.parse(await readFile(`${folder}/${file}`, 'utf8'))));
  const manifest = { version: 1, edition: pack, generator: 'Blender 5.2.3 LTS Release Candidate', units: 'metres', up: '+Y', forward: '+Z', pivot: 'ground-centre', compression: 'EXT_meshopt_compression', skeletalAnimation: true, referenceDate: '2026-10-22', models, totalBytes: models.reduce((sum, model) => sum + model.bytes, 0), totalTriangles: models.reduce((sum, model) => sum + model.triangles, 0) };
  await writeFile(`public/models/${pack}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  inventories[pack] = models.map(model => model.id);
}
console.log(Object.fromEntries(Object.entries(inventories).map(([pack, ids]) => [pack, ids.length])));
