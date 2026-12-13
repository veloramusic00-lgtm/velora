import type { StorageObjectInfo, StorageProvider } from './StorageProvider';

const NOT_AVAILABLE =
  'Official TeraBox Open Platform access is not currently available in this build. Register an approved application and configure a server-side OAuth proxy; private or undocumented TeraBox APIs are not used.';

export class TeraBoxStorageProvider implements StorageProvider {
  public readonly id = 'terabox' as const;
  public readonly displayName = 'TeraBox';

  public isConfigured(): boolean {
    return false;
  }

  public getConfigurationNotice(): string | null {
    return NOT_AVAILABLE;
  }

  public async connect(): Promise<{ connected: boolean; notice: string }> {
    return { connected: false, notice: NOT_AVAILABLE };
  }

  public async disconnect(): Promise<void> {
    return;
  }

  public async listFiles(_folderPath = '/'): Promise<StorageObjectInfo[]> {
    throw new Error(NOT_AVAILABLE);
  }

  public async createFolder(_folderPath: string): Promise<{ folderId: string; path: string }> {
    throw new Error(NOT_AVAILABLE);
  }

  public async uploadFile(_params: {
    localFile: File;
    folderPath: string;
    onProgress?: (percent: number) => void;
  }): Promise<StorageObjectInfo> {
    throw new Error(NOT_AVAILABLE);
  }

  public async deleteFile(_objectId: string): Promise<void> {
    throw new Error(NOT_AVAILABLE);
  }

  public async getStorageUsage(): Promise<{ usedBytes: number | null; quotaBytes: number | null }> {
    throw new Error(NOT_AVAILABLE);
  }
}

export const teraBoxStorageProvider = new TeraBoxStorageProvider();
