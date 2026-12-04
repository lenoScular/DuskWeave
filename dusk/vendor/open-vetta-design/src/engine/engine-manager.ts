// Dusk adapter: only the fixed local preview build may execute, not the SDK command API.
import type { PluginContext } from '@vetta-org/plugin-sdk';
export async function installDesignDependencies(_ctx: PluginContext, _directory: string, _allowlist: unknown[], _onProgress?: unknown) {
  // Only bundled dependencies are available. Rebuild from the canvas after a source restore.
}
