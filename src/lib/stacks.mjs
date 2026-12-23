import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, readJson } from './util.mjs';

export async function listStacks() {
  const dir = path.join(ROOT, 'stacks');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  return Promise.all(files.map((f) => readJson(path.join(dir, f))));
}

export async function getStack(id) {
  const all = await listStacks();
  const found = all.find((s) => s.id === id);
  if (!found) throw new Error(`Unknown stack "${id}". Available: ${all.map((s) => s.id).join(', ')}`);
  return found;
}
