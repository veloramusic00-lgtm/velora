export interface StorageObjectInfo {
  objectId: string;
  path: string;
  name: string;
  sizeBytes: number | null;
  modifiedAtIso: string | null;
  checksumSha256: string | null;
}

export interface StorageProvider {
  readonly id: 'supabase' | 'terabox';
  readonly displayName: string;
  isConfigured(): boolean;
  getConfigurationNotice(): string | null;
  connect(): Promise<{ connected: boolean; notice: string }>;
  disconnect(): Promise<void>;
  listFiles(folderPath?: string): Promise<StorageObjectInfo[]>;
  createFolder(folderPath: string): Promise<{ folderId: string; path: string }>;
  uploadFile(params: {
    localFile: File;
    folderPath: string;
    onProgress?: (percent: number) => void;
  }): Promise<StorageObjectInfo>;
  deleteFile(objectId: string): Promise<void>;
  getStorageUsage(): Promise<{ usedBytes: number | null; quotaBytes: number | null }>;
}
