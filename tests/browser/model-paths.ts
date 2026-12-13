import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Development serves the logical URL. Production rewrites the same bytes
// to a content-addressed path before Three sends the request.
export function modelPaths(...logical: string[]) {
  const paths = new Map<string, string>();
  for (const path of logical) {
    const hash = createHash('sha256').update(readFileSync('public' + path)).digest('hex');
    paths.set(path, path);
    paths.set('/game-assets/' + hash + '.glb', path);
  }
  return paths;
}
