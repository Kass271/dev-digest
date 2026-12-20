import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface Label {
  name: string;
  color: string;
}

export interface LabelDiff {
  toCreate: Label[];
  toUpdate: Label[];
  toDelete: string[];
}

export function diffLabels(current: Label[], desired: Label[]): LabelDiff {
  const byName = new Map(current.map((l) => [l.name.toLowerCase(), l]));
  const wanted = new Set(desired.map((l) => l.name.toLowerCase()));
  const toCreate: Label[] = [];
  const toUpdate: Label[] = [];
  for (const d of desired) {
    const existing = byName.get(d.name.toLowerCase());
    if (!existing) toCreate.push(d);
    else if (existing.color.toLowerCase() !== d.color.toLowerCase()) toUpdate.push(d);
  }
  const toDelete = current.filter((l) => !wanted.has(l.name.toLowerCase())).map((l) => l.name);
  return { toCreate, toUpdate, toDelete };
}

export async function fetchLabels(repo: string, token: string): Promise<Label[]> {
  const res = await fetch(`https://api.github.com/repos/${repo}/labels?per_page=100`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) {
    throw new Error(`GitHub labels request failed: ${res.status}`);
  }
  const body = (await res.json()) as Array<{ name: string; color: string }>;
  return body.map((l) => ({ name: l.name, color: l.color }));
}

export async function planLabelSync(
  repo: string,
  token: string,
  desiredFile: string,
  cacheDir: string,
): Promise<LabelDiff> {
  const desired = JSON.parse(await readFile(desiredFile, 'utf8')) as Label[];
  const current = await fetchLabels(repo, token);
  const diff = diffLabels(current, desired);
  await mkdir(cacheDir, { recursive: true });
  await writeFile(join(cacheDir, `${repo.replace('/', '__')}.json`), JSON.stringify(diff, null, 2));
  return diff;
}
