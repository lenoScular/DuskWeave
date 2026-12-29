import { DUSK_YUNSHEN_ID } from '@shared/duskRoster';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DuskStamp, duskArtwork } from './DuskRosterArt';
import { deleteRosterArt, readRosterArt, saveRosterArt } from './duskRosterStorage';

const id = 'a17a7aed-4125-4b85-958b-e80c1d3555a0';
const avatar = 'data:image/webp;base64,QUFBQQ==';
const portrait = 'data:image/webp;base64,QkJCQg==';
const persist = async () => {};

// 只模拟本机存储事务，不接触真实浏览器配置。与 settings 使用不同的存储区。
const rows = new Map<string, { id: string; avatar?: string; portrait?: string }>();
beforeEach(() => {
  const db = {
    close() {},
    transaction() {
      const tx = {
        oncomplete: () => {},
        objectStore: () => ({
          getAll: () => ({ result: structuredClone([...rows.values()]) }),
          get: (key: string) => {
            const read = { result: structuredClone(rows.get(key)), onsuccess: () => {} };
            queueMicrotask(() => read.onsuccess());
            return read;
          },
          put: (entry: { id: string }) => rows.set(entry.id, structuredClone(entry)),
          delete: (key: string) => rows.delete(key),
        }),
      };
      queueMicrotask(() => queueMicrotask(() => tx.oncomplete()));
      return tx;
    },
  };
  vi.stubGlobal('indexedDB', {
    open() {
      const request = { result: db, onsuccess: () => {} };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  });
});
afterEach(() => {
  rows.clear();
  vi.unstubAllGlobals();
});

it('同一角色按槽替换、移除，重读保留另一张；删除集群一并清理本地成员图片', async () => {
  await saveRosterArt(id, { avatar }, persist);
  await saveRosterArt(id, { portrait }, persist);
  await saveRosterArt(DUSK_YUNSHEN_ID, { avatar }, persist);
  expect((await readRosterArt())[id]).toEqual({ avatar, portrait });
  await saveRosterArt(id, { avatar: null }, persist);
  expect((await readRosterArt())[id]).toEqual({ portrait });
  await deleteRosterArt([id, DUSK_YUNSHEN_ID]);
  expect(await readRosterArt()).toEqual({});
});

it('保存设置失败回滚图片，拒绝非本地位图地址与坏身份，空修改不依赖存储可用', async () => {
  await saveRosterArt(id, { avatar }, persist);
  await expect(
    saveRosterArt(id, { avatar: portrait, portrait }, async () => {
      throw Error('disk');
    })
  ).rejects.toThrow();
  expect((await readRosterArt())[id]).toEqual({ avatar });
  rows.set(DUSK_YUNSHEN_ID, { id: DUSK_YUNSHEN_ID, portrait: 'https://example.invalid' });
  expect((await readRosterArt())[DUSK_YUNSHEN_ID]).toBeUndefined();
  const commit = vi.fn(persist);
  await expect(saveRosterArt('bad', { avatar }, commit)).rejects.toThrow();
  await expect(
    saveRosterArt(id, { portrait: 'data:image/svg+xml;base64,QUFB' }, commit)
  ).rejects.toThrow();
  expect(commit).not.toHaveBeenCalled();
  vi.stubGlobal('indexedDB', undefined);
  await saveRosterArt(id, {}, commit);
  expect(commit).toHaveBeenCalledOnce();
});

it('内置与自建档案均按角色 ID 叠加自定义图片，未覆盖的槽仍用原图', () => {
  const library = {
    [id]: { avatar, portrait },
    [DUSK_YUNSHEN_ID]: { avatar },
    yunshen: { avatar: 'default-avatar', portrait: 'default-portrait' },
  };
  expect(duskArtwork({ id }, library)).toEqual({ avatar, portrait });
  expect(duskArtwork({ id: DUSK_YUNSHEN_ID }, library)).toEqual({
    avatar,
    portrait: 'default-portrait',
  });
});

it('只换头像不会产生空的简介照；只换简介照不吞掉首字头像', () => {
  const card = { id, name: '清风' };
  const library = { [id]: { avatar } };
  expect(renderToStaticMarkup(createElement(DuskStamp, { card, library }))).toContain(avatar);
  expect(duskArtwork(card, library)).toBeUndefined();
  expect(
    renderToStaticMarkup(createElement(DuskStamp, { card, library: { [id]: { portrait } } }))
  ).toContain('清');
});
