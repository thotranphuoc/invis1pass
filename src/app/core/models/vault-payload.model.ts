import type { VaultEntry } from './vault-entry.model';
import type { Folder } from './folder.model';

export interface VaultPayload {
  entries: VaultEntry[];
  folders: Folder[];
}
