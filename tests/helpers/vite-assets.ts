import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

export async function loadWithViteAssets<T>(load: () => Promise<T>): Promise<T> {
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith('.') && context.parentURL) {
        if (specifier.endsWith('.css')) return { url: 'data:text/javascript,export%20{}', shortCircuit: true };
        if (specifier.endsWith('.md?raw')) {
          const url = new URL(specifier.slice(0, -4), context.parentURL);
          const source = 'export default ' + JSON.stringify(readFileSync(url, 'utf8'));
          return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
        }
      }
      return nextResolve(specifier, context);
    },
  });
  try {
    return await load();
  } finally {
    hooks.deregister();
  }
}
