import { describe, expect, it } from 'vitest';
import { mergeAndroidAvds } from './discovery';

describe('本机 Android 模拟器列表', () => {
  it('合并已启动与未授权的同名 AVD，不列 USB 或网络设备', async () => {
    const result = await mergeAndroidAvds(
      'Pixel_9\nFold_API_36\nTablet\nPixel_9\n',
      `List of devices attached\nemulator-5554 device model:Pixel_9\nemulator-5556 unauthorized\nusb-device device model:Phone\n192.168.0.3:5555 device\n`,
      async (serial) => (serial === 'emulator-5554' ? 'Pixel_9' : 'Fold_API_36')
    );
    expect(result).toEqual([
      {
        id: 'android:emulator-5554',
        name: 'Pixel 9',
        state: 'running',
        serial: 'emulator-5554',
        avd: 'Pixel_9',
      },
      {
        id: 'android:emulator-5556',
        name: 'Fold API 36',
        state: 'unauthorized',
        serial: 'emulator-5556',
        avd: 'Fold_API_36',
      },
      { id: 'avd:Tablet', name: 'Tablet', state: 'stopped', avd: 'Tablet' },
    ]);
  });
  it('不能把工具日志、无效标识和可疑控制台名变成启动目标', async () => {
    const result = await mergeAndroidAvds(
      '帮助信息\n../../foo\n-option\nValid\n',
      'emulator-5554;bad device\nemulator-5560 offline\n',
      async () => '../bad'
    );
    expect(result).toEqual([
      {
        id: 'android:emulator-5560',
        name: 'emulator-5560',
        state: 'offline',
        serial: 'emulator-5560',
      },
      { id: 'avd:Valid', name: 'Valid', state: 'stopped', avd: 'Valid' },
    ]);
  });
});
