import { IS_CN_SITE } from './site-edition.js';
import type { BackendId } from './backends.js';

// Canonical lobby destinations match the standalone game-lobby deployment.
// Navigation never carries a room, token, current query or invite destination.
export function gameLobbyURL(_backend?: BackendId): string {
  return IS_CN_SITE
    ? 'https://magical-athlete-online.cn/'
    : 'https://game-lobby.qiuh23.workers.dev/';
}
