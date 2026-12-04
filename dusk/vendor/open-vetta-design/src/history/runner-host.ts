// Dusk maps the fixed upstream history commands to its scoped design host.
import type { PluginContext } from '@vetta-org/plugin-sdk';
export async function runHistoryCommand<T>(ctx: PluginContext, request: Record<string, unknown>): Promise<T> {
  return await (ctx as unknown as { history: (request: unknown) => Promise<T> }).history(request);
}
