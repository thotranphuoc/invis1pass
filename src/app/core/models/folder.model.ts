export interface Folder {
  id: string;
  name: string;
}

export const DEFAULT_FOLDERS: Folder[] = [
  { id: 'default-work', name: 'Work' },
  { id: 'default-social', name: 'Social' },
  { id: 'default-finance', name: 'Finance' },
  { id: 'default-personal', name: 'Personal' },
  { id: 'default-other', name: 'Other' },
];
