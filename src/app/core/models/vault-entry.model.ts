export interface VaultEntry {
  id: string;
  title: string;
  url: string;
  username: string;
  password: string;
  createdAt: number;
  folderId?: string;
  tags?: string[];
  notes?: string;
}
