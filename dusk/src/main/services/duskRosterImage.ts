import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  imageEndpointUsesSecureTransport,
  resolveImageGenerationConfig,
} from '@shared/imageGeneration';
import { compileRules, findSpans } from '@shared/privacyMask/rules';
import { DEFAULT_PRIVACY_MASK_SETTINGS } from '@shared/privacyMask/settings';
import { readImageFacts } from '@shared/secretary/imageBytes';
import { effectiveDisabledBuiltinTools } from '@shared/types/builtinTools';
import { generate } from '../../agent/imageGeneration/engine';
import { providersFromSettings, readSettingsState } from './agentHost';
import { localMainContents } from './renderers';

const secrets = compileRules({ ...DEFAULT_PRIVACY_MASK_SETTINGS, enabled: true });
const keys = ['slot', 'description', 'confirmed', 'providerId', 'modelId'];
let generating = false;

export type DuskRosterImageResult =
  | { ok: true; bytes: Uint8Array<ArrayBuffer>; mimeType: string }
  | { ok: false; error: 'invalid' | 'unavailable' | 'busy' | 'failed' };

function parse(input: unknown) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !keys.includes(key)) ||
    !('confirmed' in input) ||
    input.confirmed !== true ||
    !('slot' in input) ||
    (input.slot !== 'avatar' && input.slot !== 'portrait') ||
    !('description' in input) ||
    typeof input.description !== 'string' ||
    !('providerId' in input) ||
    typeof input.providerId !== 'string' ||
    !('modelId' in input) ||
    typeof input.modelId !== 'string'
  )
    return;
  const description = input.description.trim();
  if (
    !description ||
    input.description.length > 300 ||
    findSpans(description, secrets).length ||
    /data:image\/|\b(?:sk-|Bearer\s+)\S+/i.test(description)
  )
    return;
  const subject = input.slot === 'avatar' ? '1:1 方形头像，面部居中' : '4:5 竖版简介照，半身构图';
  return {
    providerId: input.providerId,
    modelId: input.modelId,
    prompt: `为虚构角色画一张${subject}，无文字、无水印。角色描述：${description}`,
  };
}

/** 只接受本地主窗主动确认的单张文生图。临时目录不复用会话或用户的 scratch。 */
export async function generateDuskRosterImage(
  senderId: number,
  input: unknown
): Promise<DuskRosterImageResult> {
  const sender = localMainContents();
  if (!sender || sender.id !== senderId) return { ok: false, error: 'unavailable' };
  const request = parse(input);
  if (!request) return { ok: false, error: 'invalid' };
  if (generating) return { ok: false, error: 'busy' };
  generating = true;
  let temp: string | undefined;
  try {
    const state = readSettingsState();
    if (
      !state ||
      effectiveDisabledBuiltinTools(state.disabledBuiltinTools).includes('image_generation')
    )
      return { ok: false, error: 'unavailable' };
    const { config } = resolveImageGenerationConfig(
      state.imageGenerationModel,
      providersFromSettings()
    );
    if (
      !config ||
      config.providerId !== request.providerId ||
      config.modelId !== request.modelId ||
      !imageEndpointUsesSecureTransport(new URL(config.baseUrl)) ||
      request.prompt.includes(config.apiKey)
    )
      return { ok: false, error: 'unavailable' };
    temp = await mkdtemp(join(tmpdir(), 'dusk-roster-'));
    const { items, images } = await generate(
      config,
      { prompt: request.prompt, count: 1, referenceImages: [] },
      {
        cwd: temp,
        homeDir: temp,
        confirmOutside: async () => {
          throw new Error('No references');
        },
      },
      randomUUID(),
      randomUUID()
    );
    const image = images[0];
    if (
      items[0]?.status !== 'success' ||
      !image ||
      items[0].mimeType !== image.mimeType ||
      image.data.length > 28_000_000
    )
      return { ok: false, error: 'failed' };
    const bytes = Buffer.from(image.data, 'base64');
    const facts = readImageFacts(bytes);
    if (
      !facts?.width ||
      !facts.height ||
      facts.width * facts.height > 32_000_000 ||
      facts.format === 'gif' ||
      facts.mimeType !== image.mimeType
    )
      return { ok: false, error: 'failed' };
    return { ok: true, bytes: Uint8Array.from(bytes), mimeType: facts.mimeType };
  } catch {
    return { ok: false, error: 'failed' };
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true }).catch(() => {});
    generating = false;
  }
}
