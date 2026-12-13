import { describe, expect, it } from 'vitest';
import { teraBoxStorageProvider } from '../TeraBoxStorageProvider';

describe('TeraBox official storage provider', () => {
  it('reports official API access as unavailable instead of simulating success', async () => {
    expect(teraBoxStorageProvider.isConfigured()).toBe(false);
    await expect(teraBoxStorageProvider.connect()).resolves.toEqual(
      expect.objectContaining({ connected: false })
    );
    await expect(teraBoxStorageProvider.listFiles()).rejects.toThrow(
      'Official TeraBox Open Platform access'
    );
  });
});
