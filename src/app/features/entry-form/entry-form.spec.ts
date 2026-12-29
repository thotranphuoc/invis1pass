import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { EntryForm } from './entry-form';
import { VaultStateService } from '../../core/services/vault-state.service';
import { VaultApiService, type VaultBlob, type VaultRow } from '../../core/services/vault-api.service';
import { AuthService } from '../../core/services/auth.service';
import { ErrorLogService } from '../../core/services/error-log.service';

describe('EntryForm saving', () => {
  let vault: VaultStateService;
  let uid: string | null;
  let routeParams: Record<string, string>;

  beforeEach(async () => {
    uid = 'u1';
    let row: VaultRow | null = null;
    let n = 0;
    const write = async (user_id: string, blob: VaultBlob) => {
      row = { user_id, ...blob, updated_at: `v${++n}` };
      return row.updated_at;
    };
    const api = {
      getVault: async () => row,
      insertVault: write,
      updateVault: (user: string, version: string, blob: VaultBlob) =>
        row?.updated_at === version ? write(user, blob) : Promise.resolve(null),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: ActivatedRoute,
          useFactory: () => ({ snapshot: { paramMap: convertToParamMap(routeParams) } }),
        },
        { provide: VaultApiService, useValue: api },
        { provide: AuthService, useValue: { user: () => (uid ? { id: uid } : null) } },
        { provide: ErrorLogService, useValue: { log: async () => {} } },
      ],
    });
    vault = TestBed.inject(VaultStateService);
    await vault.unlock('12345678');
  });

  async function open(id?: string): Promise<EntryForm> {
    routeParams = id ? { id } : {};
    const fixture = TestBed.createComponent(EntryForm);
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  function fill(form: EntryForm): void {
    form.title.set('Gmail');
    form.username.set('me');
    form.password.set('secret');
  }

  it('is clean after a successful save', async () => {
    const form = await open();
    fill(form);
    await form.save();
    expect(form.isDirty()).toBe(false);
    expect(vault.entries().map((e) => e.title)).toEqual(['Gmail']);
  });

  it('stays dirty when the session expired, then saves once without a duplicate', async () => {
    const form = await open();
    fill(form);
    uid = null;
    await form.save();
    expect(form.isDirty()).toBe(true);

    uid = 'u1';
    await form.save();
    expect(form.isDirty()).toBe(false);
    expect(vault.entries()).toHaveLength(1);
  });

  it('saves as a new entry when the edited one was deleted meanwhile', async () => {
    const id = (await vault.addEntry({ title: 'Old', url: '', username: 'u', password: 'p' }))!;
    const form = await open(id);
    await vault.deleteEntry(id);
    form.password.set('changed');
    await form.save();
    expect(vault.entries().map((e) => [e.title, e.password])).toEqual([['Old', 'changed']]);
  });

  it('restores after an auto-lock only the fields that were changed', async () => {
    const id = (await vault.addEntry({ title: 'Gmail', url: '', username: 'me', password: 'secret' }))!;
    const form = await open(id);
    form.title.set(''); // cannot be auto-saved without a title
    form.notes.set('typed before the lock');
    await vault.autoLock('/dashboard');
    await vault.unlock('12345678');
    await vault.updateEntry(id, { username: 'changed elsewhere' });
    const resumed = await open(id);
    await vi.waitFor(() => expect(resumed.notes()).toBe('typed before the lock'));
    expect(resumed.title()).toBe('');
    expect(resumed.username()).toBe('changed elsewhere');
  });
});
