/** 回忆录照片存放在 IndexedDB：localStorage 只有约 5MB，放不下图片。键为 “行程ID/照片ID”。 */
"use client";

const STORE = "photos";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("xingjian-photos", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("浏览器不允许保存照片"));
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(new Error("照片保存失败，可能是空间不足"));
      transaction.onabort = () => reject(new Error("照片保存失败，可能是空间不足"));
    });
  } finally {
    database.close();
  }
}

export const savePhoto = (key: string, data: string) =>
  run("readwrite", (store) => store.put(data, key));
export const deletePhoto = (key: string) =>
  run("readwrite", (store) => store.delete(key));

export async function loadPhotos(keys: string[]): Promise<Map<string, string>> {
  const entries = await Promise.all(
    keys.map(
      async (key) =>
        [
          key,
          await run<string | undefined>("readonly", (store) => store.get(key)),
        ] as const,
    ),
  );
  return new Map(entries.filter((entry): entry is [string, string] => Boolean(entry[1])));
}

/** 行程被删除或淘汰后，清掉不再属于任何行程的照片 */
export async function prunePhotos(tripIds: string[]): Promise<void> {
  const keys = await run("readonly", (store) => store.getAllKeys());
  const valid = new Set(tripIds);
  await Promise.all(
    keys
      .map(String)
      .filter((key) => !valid.has(key.split("/")[0]))
      .map(deletePhoto),
  );
}
