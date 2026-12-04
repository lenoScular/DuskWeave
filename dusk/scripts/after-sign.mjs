import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { notarizeApp, notaryCredentials, shouldNotarize } from '../src/tooling/notarizeApp.mjs';

/**
 * 没有 Developer ID 证书时 electron-builder 会跳过签名，产物只剩 Electron 自带的 linker 签名，
 * 包结构与 Info.plist 不匹配（spctl 报 "code has no resources"），Apple Silicon 上可能起不来。
 * 这里补一次 ad-hoc 签名：能正常启动，但 Gatekeeper 仍要求用户右键打开，也装不了自动更新。
 */
function adhocSign(appDir, productFilename) {
  if (!process.env.CSC_LINK && !process.env.CSC_NAME) {
    const app = path.join(appDir, `${productFilename}.app`);
    try {
      execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'pipe' });
      console.warn(
        '  • ad-hoc signed (no Developer ID): app runs, but Gatekeeper still blocks and ' +
          'auto-install stays disabled'
      );
    } catch (error) {
      console.warn(`  • ad-hoc signing failed: ${error instanceof Error ? error.message : error}`);
    }
  }
}

export default async function afterSign(context) {
  if (context.electronPlatformName === 'darwin') {
    adhocSign(context.appOutDir, context.packager.appInfo.productFilename);
  }
  if (!shouldNotarize(context)) return;
  const creds = notaryCredentials(process.env);
  if (!creds) {
    console.warn(
      '  • skipped notarization: APPLE_ID / APPLE_APP_SPECIFIC_PASSWORD / APPLE_TEAM_ID not set'
    );
    return;
  }
  const app = `${context.packager.appInfo.productFilename}.app`;
  await notarizeApp(path.join(context.appOutDir, app), creds);
}
