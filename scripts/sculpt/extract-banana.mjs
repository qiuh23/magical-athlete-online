// Banana's runtime override retains its independently validated prefixed clips.
import { copyFile } from 'node:fs/promises';

const stage = 'tmp/sculpt-stage/';
for (const name of ['banana.glb', 'banana-economy.glb']) {
  await copyFile(stage + name, 'public/models/banana/' + name);
}
await copyFile(stage + 'banana.blend', 'assets/blender/banana.blend');
