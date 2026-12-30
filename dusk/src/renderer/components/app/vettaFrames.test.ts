import { describe, expect, it } from 'vitest';
import {
  prioritizeFrames,
  visibleFrames,
} from '../../../../vendor/open-vetta-design/src/canvas/frame-priority';

describe('设计画布首屏队列', () => {
  const frames = [
    { id: 'busy', x: -1135, y: -810, width: 1407, height: 879 },
    { id: 'trace', x: -1135, y: 166, width: 1407, height: 879 },
    { id: 'error', x: 350, y: -810, width: 1407, height: 879 },
    { id: 'sources', x: 350, y: 166, width: 1407, height: 879 },
  ];
  it('屏外两张不占位；实际重叠面积大的先画，贴边不算可见', () => {
    expect(visibleFrames(frames, { x: 761, y: 112, width: 639, height: 761 })).toEqual(['sources']);
    expect(visibleFrames(frames, { x: 272, y: 0, width: 639, height: 761 })).toEqual([
      'sources',
      'error',
    ]);
    expect(visibleFrames(frames, { x: 0, y: 0, width: 0, height: 0 })).toEqual([]);
  });
  it('超时让位，不丢弃可见画板，不抢占已强制挂载的画板', () => {
    const ids = ['first', 'second', 'third', 'last'];
    expect(prioritizeFrames(ids, ['first', 'second'])).toEqual([
      'third',
      'last',
      'first',
      'second',
    ]);
    expect(prioritizeFrames(['third', 'first'], ['first', 'second'])).toEqual(['third', 'first']);
    expect(prioritizeFrames(ids, [])).toEqual(ids);
  });
});
