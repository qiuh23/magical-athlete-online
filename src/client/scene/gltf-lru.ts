import { useGLTF } from '@react-three/drei';

export class GltfLruCache {
  private readonly refs = new Map<string, number>();

  constructor(private readonly maxEntries: number, private readonly onEvict: (url: string) => void) {}

  acquire(url: string) {
    this.refresh(url, (this.refs.get(url) ?? 0) + 1);
  }

  release(url: string) {
    const refs = this.refs.get(url);
    if (!refs) return;
    this.refresh(url, refs - 1);
    this.evict();
  }

  touch(url: string) {
    this.refresh(url, this.refs.get(url) ?? 0);
    this.evict();
  }

  private refresh(url: string, refs: number) {
    this.refs.delete(url);
    this.refs.set(url, refs);
  }

  private evict() {
    for (const [url, refs] of this.refs) {
      if (this.refs.size <= this.maxEntries) break;
      if (refs > 0) continue;
      this.refs.delete(url);
      this.onEvict(url);
    }
  }
}

export const characterGltfLru = new GltfLruCache(24, url => useGLTF.clear(url));
