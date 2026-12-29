/** One password change. Only the most recent PASSWORD_HISTORY_KEEP items keep the old password. */
export interface PasswordHistoryItem {
  changedAt: number; // timestamp of the change
  oldPassword?: string; // password that was replaced — encrypted inside vault blob
}

/** How many previous passwords are kept in full. */
export const PASSWORD_HISTORY_KEEP = 2;
/** How many change timestamps are kept in total. */
export const PASSWORD_HISTORY_MAX_LOG = 20;

export interface VaultEntry {
  id: string;
  title: string;
  url: string;
  username: string;
  password: string;
  createdAt: number;
  folderId?: string;
  tags?: string[];
  totpSecret?: string; // base32 TOTP secret — encrypted inside vault blob
  notes?: string;
  passwordUpdatedAt?: number; // last time the password was changed
  passwordHistory?: PasswordHistoryItem[]; // newest first
}
