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
}
