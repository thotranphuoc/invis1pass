import { createClient } from '@supabase/supabase-js';
import {
  claimManualSlot,
  MANUAL_COOLDOWN_MS,
} from '../../../../supabase/functions/send-vault-backup/manual-slot';

const USER = 'user-1';
const NOW = Date.parse('2026-12-29T08:00:00.000Z');

/** Real supabase-js client over a fake PostgREST holding at most one backup_settings row. */
function setup(lastManualAt: string | null | undefined, failWith?: string) {
  let row =
    lastManualAt === undefined
      ? null
      : {
          user_id: USER,
          email: 'me@example.com',
          frequency: 'weekly',
          last_sent_at: null as string | null,
          last_manual_at: lastManualAt,
        };
  const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const reply = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    if (failWith) return reply({ message: failWith }, 500);
    const params = new URL(String(input)).searchParams;
    if (!row || params.get('user_id') !== `eq.${row.user_id}`) return reply([]);
    if (init?.method === 'PATCH') {
      const cutoff = /^\(last_manual_at\.is\.null,last_manual_at\.lte\."([^"]+)"\)$/.exec(
        params.get('or') ?? '',
      )?.[1];
      if (!cutoff) throw new Error('update must be conditional on last_manual_at');
      if (row.last_manual_at && Date.parse(row.last_manual_at) > Date.parse(cutoff)) return reply([]);
      row = { ...row, ...JSON.parse(String(init.body)) };
    }
    return reply([row]);
  };
  const client = createClient('http://localhost', 'test-key', {
    auth: { persistSession: false, storageKey: 'backup-manual-slot-spec' },
    global: { fetch: fakeFetch as typeof fetch },
  });
  return { client, lastManualAt: () => row?.last_manual_at };
}

describe('claimManualSlot', () => {
  it('records the send time before returning the row on a first send', async () => {
    const db = setup(null);
    const slot = await claimManualSlot(db.client, USER, NOW);
    expect(slot).toMatchObject({ row: { user_id: USER, email: 'me@example.com' } });
    expect(db.lastManualAt()).toBe(new Date(NOW).toISOString());
  });

  it('gives the slot to only one of several simultaneous requests', async () => {
    const db = setup(null);
    const slots = await Promise.all(
      Array.from({ length: 5 }, () => claimManualSlot(db.client, USER, NOW)),
    );
    expect(slots.filter((s) => 'row' in s)).toHaveLength(1);
    expect(slots.filter((s) => 'error' in s && s.error === 'rate_limited')).toHaveLength(4);
  });

  it('refuses during the cooldown and leaves the recorded time alone', async () => {
    const last = new Date(NOW - MANUAL_COOLDOWN_MS + 1).toISOString();
    const db = setup(last);
    expect(await claimManualSlot(db.client, USER, NOW)).toEqual({
      error: 'rate_limited',
      httpStatus: 429,
    });
    expect(db.lastManualAt()).toBe(last);
  });

  it('allows another send once the cooldown has passed', async () => {
    const db = setup(new Date(NOW - MANUAL_COOLDOWN_MS).toISOString());
    expect(await claimManualSlot(db.client, USER, NOW)).toHaveProperty('row');
  });

  it('reports a missing backup email', async () => {
    const db = setup(undefined);
    expect(await claimManualSlot(db.client, USER, NOW)).toEqual({
      error: 'no_backup_email',
      httpStatus: 400,
    });
  });

  it('does not hand out a slot when the database fails', async () => {
    const db = setup(null, 'boom');
    expect(await claimManualSlot(db.client, USER, NOW)).toEqual({ error: 'boom', httpStatus: 500 });
  });
});
