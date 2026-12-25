import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmdirSync, rmSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';

// Public, self-contained media only. Never include configuration, HTML, code,
// room snapshots or credentials. GLB textures are embedded in this project.
const media = new Set(['.glb', '.png', '.jpg', '.jpeg', '.webp', '.avif', '.svg', '.gif', '.ktx2', '.mp3', '.ogg', '.wav', '.mp4', '.webm', '.woff', '.woff2', '.ttf']);
export function publicAssets(directory: string) {
  const urls: Record<string, string> = {};
  const files = new Map<string, Buffer>();
  function visit(folder: string) {
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) visit(path);
      // Do not follow symlinks outside the public directory.
      else if (entry.isFile() && media.has(extname(path).toLowerCase())) {
        const bytes = readFileSync(path);
        const hash = createHash('sha256').update(bytes).digest('hex');
        const output = `game-assets/${hash}${extname(path).toLowerCase()}`;
        urls[`/${relative(directory, path).split('\\').join('/')}`] = `/${output}`;
        files.set(output, bytes);
      }
    }
  }
  visit(directory);
  return { urls, files };
}

export function publicAssetPlugin(): Plugin {
  let assets: ReturnType<typeof publicAssets>;
  let outputDirectory: string;
  let copiesPublicDirectory: boolean;
  return {
    name: 'content-addressed-public-media',
    apply: 'build',
    config(config) {
      assets = publicAssets(resolve(config.root ?? '.', 'public'));
      return { define: { __PUBLIC_ASSET_URLS__: JSON.stringify(assets.urls) } };
    },
    configResolved(config) {
      outputDirectory = resolve(config.root, config.build.outDir);
      copiesPublicDirectory = !!config.publicDir && config.build.copyPublicDir;
    },
    generateBundle() {
      for (const [fileName, source] of assets.files) this.emitFile({ type: 'asset', fileName, source });
      // Diagnostic manifest, not a mutable runtime dependency. Each JS bundle
      // embeds its own map so an old tab cannot select new deployment bytes.
      this.emitFile({ type: 'asset', fileName: 'asset-manifest.json', source: JSON.stringify({ version: 1, urls: assets.urls }, null, 2) + '\n' });
    },
    writeBundle(_options, bundle) {
      if (!copiesPublicDirectory) return;
      for (const [logical, hashed] of Object.entries(assets.urls)) {
        // CSS fonts and the implicit browser favicon also have fixed URLs.
        if (logical.startsWith('/fonts/') || logical === '/favicon.svg' || !bundle[hashed.slice(1)]) continue;
        const copy = join(outputDirectory, logical.slice(1));
        rmSync(copy, { force: true });
        for (let directory = dirname(copy); directory !== outputDirectory; directory = dirname(directory)) {
          if (!existsSync(directory)) continue;
          if (readdirSync(directory).length) break;
          rmdirSync(directory);
        }
      }
    },
  };
}
