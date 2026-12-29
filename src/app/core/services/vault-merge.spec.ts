import { describe, it, expect } from 'vitest';
import { mergeVaults } from './vault-merge';
import { applyPasswordChange } from './vault-state.service';
import type { VaultEntry, VaultPayload } from '../models';

const entry = (id: string, patch: Partial<VaultEntry> = {}): VaultEntry => ({
  id, title: id, url: '', username: 'u', password: 'p0', createdAt: 0, ...patch,
});
const vault = (...entries: VaultEntry[]): VaultPayload => ({ entries, folders: [{ id: 'f1', name: 'Work' }] });
const ids = (v: VaultPayload) => v.entries.map((e) => e.id).sort();

describe('mergeVaults', () => {
  it('keeps entries added on both sides', () => {
    const base = vault(entry('a'));
    expect(ids(mergeVaults(base, vault(entry('a'), entry('b')), vault(entry('a'), entry('c'))))).toEqual(['a', 'b', 'c']);
  });

  it('applies deletions from either side when the other side did not touch the entry', () => {
    const base = vault(entry('a'), entry('b'), entry('c'));
    expect(ids(mergeVaults(base, vault(entry('b'), entry('c')), vault(entry('a'), entry('c'))))).toEqual(['c']);
  });

  it('keeps an entry that was deleted on one side but edited on the other', () => {
    const base = vault(entry('a'), entry('b'));
    const local = vault(entry('a', { notes: 'edited here' }));
    const remote = vault(entry('b', { notes: 'edited there' }));
    expect(ids(mergeVaults(base, local, remote))).toEqual(['a', 'b']);
  });

  it('combines edits to different fields of the same entry, including a cleared one', () => {
    const base = vault(entry('a', { notes: 'old' }));
    const local = vault(entry('a', { notes: undefined }));
    const remote = vault(entry('a', { notes: 'old', url: 'new.example' }));
    const merged = mergeVaults(base, local, remote).entries[0]!;
    expect(merged.notes).toBeUndefined();
    expect(merged.url).toBe('new.example');
  });

  it('takes a password changed only on the server together with its history', () => {
    const base = vault(entry('a'));
    const changed = applyPasswordChange(entry('a'), 'remote', 5);
    expect(mergeVaults(base, vault(entry('a', { title: 'x' })), vault(changed)).entries[0]).toEqual({ ...changed, title: 'x' });
  });

  it('keeps the other password in history when both sides changed it', () => {
    const base = vault(entry('a'));
    const local = vault(applyPasswordChange(entry('a'), 'local', 10));
    const remote = vault(applyPasswordChange(entry('a'), 'remote', 5));
    const merged = mergeVaults(base, local, remote, 20).entries[0]!;
    expect(merged.password).toBe('local');
    expect(merged.passwordHistory).toEqual([
      { changedAt: 20, oldPassword: 'remote' },
      { changedAt: 10, oldPassword: 'p0' },
    ]);
  });

  it('clears the folder of an entry whose folder was deleted elsewhere', () => {
    const base = vault();
    const remote: VaultPayload = { entries: [], folders: [] };
    const merged = mergeVaults(base, vault(entry('a', { folderId: 'f1' })), remote);
    expect(merged.folders).toEqual([]);
    expect(merged.entries[0]!.folderId).toBeUndefined();
  });
});
