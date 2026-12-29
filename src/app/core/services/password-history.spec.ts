import { describe, it, expect } from 'vitest';
import { applyPasswordChange } from './vault-state.service';
import type { VaultEntry } from '../models';

const base: VaultEntry = {
  id: '1', title: 'Gmail', url: '', username: 'u', password: 'p0', createdAt: 0,
};

describe('applyPasswordChange', () => {
  it('leaves the entry untouched when the password is unchanged', () => {
    expect(applyPasswordChange(base, 'p0', 10)).toBe(base);
  });

  it('records change time and keeps only the 2 most recent old passwords', () => {
    let e = base;
    e = applyPasswordChange(e, 'p1', 1);
    e = applyPasswordChange(e, 'p2', 2);
    e = applyPasswordChange(e, 'p3', 3);
    expect(e.password).toBe('p3');
    expect(e.passwordUpdatedAt).toBe(3);
    expect(e.passwordHistory).toEqual([
      { changedAt: 3, oldPassword: 'p2' },
      { changedAt: 2, oldPassword: 'p1' },
      { changedAt: 1 },
    ]);
  });

  it('caps the change log at 20 items', () => {
    let e = base;
    for (let i = 1; i <= 25; i++) e = applyPasswordChange(e, 'p' + i, i);
    expect(e.passwordHistory).toHaveLength(20);
    expect(e.passwordHistory!.filter((h) => h.oldPassword)).toHaveLength(2);
  });
});
