import type { Folder, PasswordHistoryItem, VaultEntry, VaultPayload } from '../models';
import { PASSWORD_HISTORY_KEEP, PASSWORD_HISTORY_MAX_LOG } from '../models';

/** These describe one password change together, so they are always taken from the same side. */
const PASSWORD_FIELDS = new Set(['password', 'passwordUpdatedAt', 'passwordHistory']);

type Fields = Record<string, unknown>;

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Field by field: a local change wins, anything untouched locally follows the server. */
function mergeFields<T extends object>(base: T | undefined, local: T, remote: T): T {
  const b = (base ?? {}) as Fields;
  const l = local as Fields;
  const merged: Fields = { ...(remote as Fields) };
  for (const key of new Set([...Object.keys(b), ...Object.keys(l)])) {
    if (!same(l[key], b[key])) merged[key] = l[key];
  }
  return merged as T;
}

/** Combine both histories, newest first; `replaced` is the server password that lost to the local one. */
function mergeHistory(local: VaultEntry, remote: VaultEntry, replaced: PasswordHistoryItem): PasswordHistoryItem[] {
  const older = [...(local.passwordHistory ?? []), ...(remote.passwordHistory ?? [])].sort(
    (a, b) => b.changedAt - a.changedAt
  );
  const seen = new Set<string>();
  return [replaced, ...older]
    .filter((h) => {
      const id = h.oldPassword === undefined ? `t:${h.changedAt}` : `p:${h.oldPassword}`;
      return seen.has(id) ? false : !!seen.add(id);
    })
    .slice(0, PASSWORD_HISTORY_MAX_LOG)
    .map((h, i) => (i < PASSWORD_HISTORY_KEEP ? h : { changedAt: h.changedAt }));
}

function mergeEntry(base: VaultEntry | undefined, local: VaultEntry, remote: VaultEntry, now: number): VaultEntry {
  const merged = mergeFields(base, local, remote);
  const source = local.password === base?.password ? remote : local;
  const target = merged as unknown as Fields;
  for (const field of PASSWORD_FIELDS) target[field] = (source as unknown as Fields)[field];

  const bothChanged = local.password !== base?.password && remote.password !== base?.password;
  if (bothChanged && local.password !== remote.password) {
    // Never drop a password someone just set: the server one goes to history
    merged.passwordHistory = mergeHistory(local, remote, { changedAt: now, oldPassword: remote.password });
  }
  return merged;
}

function mergeList<T extends { id: string }>(
  base: T[],
  local: T[],
  remote: T[],
  mergeItem: (base: T | undefined, local: T, remote: T) => T
): T[] {
  const baseById = new Map(base.map((x) => [x.id, x]));
  const localById = new Map(local.map((x) => [x.id, x]));
  const remoteIds = new Set(remote.map((x) => x.id));
  const out: T[] = [];
  for (const r of remote) {
    const l = localById.get(r.id);
    const b = baseById.get(r.id);
    if (l) out.push(mergeItem(b, l, r));
    // Deleted here: honour it only if the server copy was not edited meanwhile
    else if (!b || !same(b, r)) out.push(r);
  }
  for (const l of local) {
    if (remoteIds.has(l.id)) continue;
    const b = baseById.get(l.id);
    // New here, or deleted on the server but edited here: keep
    if (!b || !same(b, l)) out.push(l);
  }
  return out;
}

/**
 * Three-way merge after another device saved first. `base` is the last version this
 * device had in common with the server. When in doubt data is kept, not dropped.
 */
export function mergeVaults(
  base: VaultPayload,
  local: VaultPayload,
  remote: VaultPayload,
  now = Date.now()
): VaultPayload {
  const folders = mergeList<Folder>(base.folders, local.folders, remote.folders, mergeFields);
  const folderIds = new Set(folders.map((f) => f.id));
  const entries = mergeList<VaultEntry>(base.entries, local.entries, remote.entries, (b, l, r) =>
    mergeEntry(b, l, r, now)
  ).map((e) => (e.folderId && !folderIds.has(e.folderId) ? { ...e, folderId: undefined } : e));
  return { entries, folders };
}
