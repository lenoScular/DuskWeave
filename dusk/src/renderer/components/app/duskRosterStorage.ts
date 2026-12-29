import { isUuid } from '@shared/builtinAgents';

export type ImageSlot = 'avatar' | 'portrait';
export type RosterArt = Partial<Record<ImageSlot, string>>;
export type ArtPatch = Partial<Record<ImageSlot, string | null>>;

const slots = ['avatar', 'portrait'] as const;
const listeners = new Set<() => void>();
export function subscribeRosterArt(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// 图片只放当前应用来源的本机存储；角色、预设和同步设置中都不嵌入图片。
function transaction(mode: IDBTransactionMode, run: (store: IDBObjectStore) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('dusk-roster-art', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('cards', { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction('cards', mode);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        run(tx.objectStore('cards'));
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

function valid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 1_048_576 &&
    /^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/u.test(value)
  );
}

function images(row: unknown): RosterArt {
  const art: RosterArt = {};
  if (row && typeof row === 'object') {
    if ('avatar' in row && valid(row.avatar)) art.avatar = row.avatar;
    if ('portrait' in row && valid(row.portrait)) art.portrait = row.portrait;
  }
  return art;
}

export async function readRosterArt(): Promise<Record<string, RosterArt>> {
  let read: IDBRequest<unknown[]>;
  await transaction('readonly', (store) => {
    read = store.getAll();
  });
  const result: Record<string, RosterArt> = {};
  for (const row of read!.result) {
    if (!row || typeof row !== 'object' || !('id' in row) || !isUuid(row.id)) continue;
    const art = images(row);
    if (art.avatar || art.portrait) result[row.id] = art;
  }
  return result;
}

async function change(id: string, patch: ArtPatch, expected?: ArtPatch) {
  const undo: ArtPatch = {};
  await transaction('readwrite', (store) => {
    const read = store.get(id);
    read.onsuccess = () => {
      const next = images(read.result);
      for (const slot of slots) {
        const value = patch[slot];
        if (value === undefined || (expected && expected[slot] !== (next[slot] ?? null))) continue;
        undo[slot] = next[slot] ?? null;
        if (value === null) delete next[slot];
        else next[slot] = value;
      }
      if (next.avatar || next.portrait) store.put({ id, ...next });
      else store.delete(id);
    };
  });
  return undo;
}

export async function saveRosterArt(id: string, patch: ArtPatch, persist: () => Promise<void>) {
  if (slots.every((slot) => patch[slot] === undefined)) return persist();
  if (!isUuid(id) || slots.some((slot) => patch[slot] != null && !valid(patch[slot])))
    throw new Error('Invalid artwork');
  const undo = await change(id, patch);
  try {
    await persist();
  } catch (error) {
    // 只撤销自己写入的槽，不覆盖另一窗口之后选用的图片。
    await change(id, undo, patch);
    throw error;
  }
  for (const listener of listeners) listener();
}

export async function deleteRosterArt(ids: string[]) {
  await transaction('readwrite', (store) => {
    for (const id of ids) if (isUuid(id)) store.delete(id);
  });
  for (const listener of listeners) listener();
}
