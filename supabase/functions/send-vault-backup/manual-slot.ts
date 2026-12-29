// Rate limit for "send now". No Deno or npm: imports here, so the app's Vitest run can cover it
// (src/app/core/services/backup-manual-slot.spec.ts).

export const MANUAL_COOLDOWN_MS = 10 * 60 * 1000;

export interface BackupRow {
  user_id: string;
  email: string;
  frequency: string;
  last_sent_at: string | null;
  last_manual_at: string | null;
}

export type ManualSlot =
  | { row: BackupRow }
  | { error: string; httpStatus: number };

const COLUMNS = 'user_id, email, frequency, last_sent_at, last_manual_at';

/**
 * Take the user's "send now" slot before any email goes out. Check and write are one UPDATE,
 * so of several simultaneous requests only one gets the row. A failed send still uses the slot.
 */
export async function claimManualSlot(
  // deno-lint-ignore no-explicit-any
  admin: { from(table: string): any },
  userId: string,
  now: number,
): Promise<ManualSlot> {
  const cutoff = new Date(now - MANUAL_COOLDOWN_MS).toISOString();
  const { data: rows, error } = await admin
    .from('backup_settings')
    .update({ last_manual_at: new Date(now).toISOString() })
    .eq('user_id', userId)
    .or(`last_manual_at.is.null,last_manual_at.lte."${cutoff}"`)
    .select(COLUMNS);
  if (error) return { error: error.message, httpStatus: 500 };
  if (rows?.length) return { row: rows[0] as BackupRow };

  // Nothing updated: either no settings yet, or still cooling down.
  const { data: existing, error: readError } = await admin
    .from('backup_settings')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (readError) return { error: readError.message, httpStatus: 500 };
  return existing
    ? { error: 'rate_limited', httpStatus: 429 }
    : { error: 'no_backup_email', httpStatus: 400 };
}
