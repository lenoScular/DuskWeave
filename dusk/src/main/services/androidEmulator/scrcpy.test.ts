import { describe, expect, it } from 'vitest';
import { SCRCPY_CODEC_H264, ScrcpyVideoReader, touchMessage } from './scrcpy';

describe('scrcpy 视频与触控协议', () => {
  it('正确接收跨 TCP 分片的设备信息、尺寸与关键帧', () => {
    const data = Buffer.alloc(1 + 64 + 4 + 12 + 12 + 3);
    data.write('暮色设备', 1);
    data.writeUInt32BE(SCRCPY_CODEC_H264, 65);
    data[69] = 0x80;
    data.writeUInt32BE(360, 73);
    data.writeUInt32BE(800, 77);
    data[81] = 0x20;
    data.writeUInt32BE(3, 89);
    data.set([1, 2, 3], 93);
    const reader = new ScrcpyVideoReader();
    expect([
      ...reader.push(data.subarray(0, 53)),
      ...reader.push(data.subarray(53, 92)),
      ...reader.push(data.subarray(92)),
    ]).toEqual([
      { type: 'meta', deviceName: '暮色设备' },
      { type: 'codec', codec: SCRCPY_CODEC_H264 },
      { type: 'session', width: 360, height: 800 },
      { type: 'packet', config: false, key: true, data: new Uint8Array([1, 2, 3]) },
    ]);
  });
  it('将指针操作编码为当前画面的坐标和尺寸', () => {
    const bytes = touchMessage('down', 0, { x: 20, y: 40, width: 360, height: 800 });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(bytes[0]).toBe(2);
    expect(view.getUint32(10)).toBe(20);
    expect(view.getUint32(14)).toBe(40);
    expect(view.getUint16(18)).toBe(360);
    expect(view.getUint16(20)).toBe(800);
  });
});
