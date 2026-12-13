interface StoredConversionSource {
  id: string;
  blob: Blob;
  name: string;
  type: string;
  lastModified: number;
}

interface StoredConversionOutput {
  id: string;
  blob: Blob;
  name: string;
  type: string;
}

const DB_NAME = 'velora_nexus_conversion_v1';
const DB_VERSION = 1;
const SOURCE_STORE = 'sources';
const OUTPUT_STORE = 'outputs';
let databasePromise: Promise<IDBDatabase> | null = null;

function storageFailure(error: DOMException | null, fallback: string): Error {
  if (error?.name === 'QuotaExceededError') {
    return new Error('Device storage is full; free space before saving conversion files.');
  }
  return error ?? new Error(fallback);
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Persistent conversion storage is unavailable in this browser.'));
  }
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SOURCE_STORE)) {
          db.createObjectStore(SOURCE_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(OUTPUT_STORE)) {
          db.createObjectStore(OUTPUT_STORE, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          databasePromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        databasePromise = null;
        reject(request.error ?? new Error('Unable to open persistent conversion storage.'));
      };
    });
  }
  return databasePromise;
}

async function writeRecord<T extends StoredConversionSource | StoredConversionOutput>(
  storeName: string,
  record: T
): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).put(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(storageFailure(transaction.error, 'Unable to persist conversion data.'));
    transaction.onabort = () =>
      reject(storageFailure(transaction.error, 'Conversion storage transaction aborted.'));
  });
}

async function readRecord<T>(storeName: string, id: string): Promise<T | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readonly').objectStore(storeName).get(id);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error ?? new Error('Unable to read persistent conversion data.'));
  });
}

async function deleteRecord(storeName: string, id: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(storageFailure(transaction.error, 'Unable to remove conversion data.'));
    transaction.onabort = () =>
      reject(storageFailure(transaction.error, 'Conversion storage transaction aborted.'));
  });
}

export class ConversionStorage {
  public async saveSource(id: string, file: File): Promise<void> {
    await writeRecord(SOURCE_STORE, {
      id,
      blob: file,
      name: file.name,
      type: file.type,
      lastModified: file.lastModified,
    });
  }

  public async getSource(id: string): Promise<File | undefined> {
    const record = await readRecord<StoredConversionSource>(SOURCE_STORE, id);
    if (!record) return undefined;
    return new File([record.blob], record.name, {
      type: record.type,
      lastModified: record.lastModified,
    });
  }

  public async saveOutput(id: string, blob: Blob, name: string): Promise<void> {
    await writeRecord(OUTPUT_STORE, { id, blob, name, type: blob.type });
  }

  public async getOutput(id: string): Promise<{ blob: Blob; fileName: string } | undefined> {
    const record = await readRecord<StoredConversionOutput>(OUTPUT_STORE, id);
    return record ? { blob: record.blob, fileName: record.name } : undefined;
  }

  public async deleteJobFiles(id: string): Promise<void> {
    await Promise.all([deleteRecord(SOURCE_STORE, id), deleteRecord(OUTPUT_STORE, id)]);
  }

  public async deleteSource(id: string): Promise<void> {
    await deleteRecord(SOURCE_STORE, id);
  }

  public async deleteOutput(id: string): Promise<void> {
    await deleteRecord(OUTPUT_STORE, id);
  }
}

export const conversionStorage = new ConversionStorage();
