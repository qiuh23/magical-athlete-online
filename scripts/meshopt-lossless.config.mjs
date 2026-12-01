// glTF Transform CLI config for geometry with exact positions, joint frames
// or vertex/index ranges in extras. Encode the existing accessors as-is.
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

export default {
  async onProgramReady({ program, io }) {
    const resolve = createRequire(realpathSync(process.argv[1])).resolve;
    const { EXTMeshoptCompression } = await import(pathToFileURL(resolve('@gltf-transform/extensions')));
    program.command('meshopt-lossless', 'Encode glTF accessors with Meshopt without quantizing or reordering vertices')
      .argument('<input>', 'Source GLB')
      .argument('<output>', 'Compressed GLB')
      .action(async ({ args }) => {
        const document = await io.read(args.input);
        document.createExtension(EXTMeshoptCompression).setRequired(true);
        await io.write(args.output, document);
      });
  },
};
