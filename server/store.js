import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { seed } from './project.js';

export async function createStore(path) {
  await mkdir(dirname(path), { recursive: true });
  let state;
  try {
    state = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    state = { draft: seed, published: null, sessions: {} };
  }

  let queue = Promise.resolve();
  return {
    read: () => state,
    update(change) {
      const pending = queue.then(async () => {
        const next = structuredClone(state);
        const result = change(next);
        const temp = `${path}.tmp`;
        await writeFile(temp, JSON.stringify(next, null, 2));
        await rename(temp, path);
        state = next;
        return result;
      });
      queue = pending.catch(() => {});
      return pending;
    }
  };
}
