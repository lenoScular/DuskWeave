import {
  DUSK_BUNDLED_IMAGE_PROVIDER_ID,
  imageEndpointUsesSecureTransport,
} from '@shared/imageGeneration';
import type { ModelProvider } from '@shared/types';

const MARKER = 'dusk-bundled-models-initialized';
const CHAT_ID = 'dusk-bundled-chat';
const IMAGE_ID = DUSK_BUNDLED_IMAGE_PROVIDER_ID;

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
}

function endpoint(value: unknown) {
  if (typeof value !== 'string' || !value || value.length > 2048 || value !== value.trim()) return;
  try {
    const url = new URL(value);
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.username ||
      url.password ||
      value.includes('?') ||
      value.includes('#')
    )
      return;
    const trustedTransport = imageEndpointUsesSecureTransport(url);
    return { baseUrl: url.href.replace(/\/+$/, ''), trustedTransport };
  } catch {
    return;
  }
}

function modelId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9._:/-]{1,200}$/i.test(value);
}

function readService(value: unknown) {
  const fields = record(value);
  const address = endpoint(fields?.baseUrl);
  const token = fields?.apiKey;
  if (!fields || !address || typeof token !== 'string' || !/^[!-~]{1,4096}$/.test(token)) return;
  return { fields, address, token };
}

export function applyBundledModelDefaults(
  settings: Record<string, unknown> | null | undefined,
  input: unknown
): Record<string, unknown> | undefined {
  const source = settings ?? {};
  if (source[MARKER] === true) return;
  const bundle = record(input);
  if (bundle?.version !== 1) return;
  const chat = readService(bundle.chat);
  const ids: unknown = chat?.fields.modelIds;
  if (!chat?.address.trustedTransport || !Array.isArray(ids) || !ids.length || ids.length > 100)
    return;
  if (!ids.every(modelId) || new Set(ids).size !== ids.length) return;
  const image = readService(bundle.image);
  const selectedImage = image?.fields.modelId;
  if (
    bundle.image !== undefined &&
    (!image || (selectedImage !== undefined && !modelId(selectedImage)))
  )
    return;

  const current = record(source['enso-settings']);
  const state = record(current?.state);
  if (
    (source['enso-settings'] !== undefined && !current) ||
    (current?.state !== undefined && !state)
  )
    return;
  const providers = state?.providers;
  if (providers !== undefined && !Array.isArray(providers)) return;
  if (providers?.length || state?.defaultModel != null || state?.imageGenerationModel != null) {
    return { ...source, [MARKER]: true };
  }

  const seed: ModelProvider[] = [
    {
      id: CHAT_ID,
      name: '本机对话服务',
      api: 'openai-completions',
      apiKey: chat.token,
      baseUrl: chat.address.baseUrl,
      catalogId: '__custom',
      enabled: true,
      autoFetchModels: false,
      models: ids.map((id) => ({ id, enabled: true })),
    },
  ];
  const enabledImageId = modelId(selectedImage) ? selectedImage : undefined;
  if (image) {
    seed.push({
      id: IMAGE_ID,
      name: '生图服务',
      api: 'openai-completions',
      apiKey: image.token,
      baseUrl: image.address.baseUrl,
      catalogId: '__custom',
      enabled: enabledImageId !== undefined,
      autoFetchModels: false,
      models: enabledImageId ? [{ id: enabledImageId, enabled: true, imageGeneration: true }] : [],
    });
  }
  return {
    ...source,
    [MARKER]: true,
    'enso-settings': {
      ...current,
      state: {
        ...state,
        providers: seed,
        defaultModel: { providerId: CHAT_ID, modelId: ids[0] },
        defaultModelFollowLast: false,
        ...(enabledImageId
          ? { imageGenerationModel: { providerId: IMAGE_ID, modelId: enabledImageId } }
          : {}),
      },
    },
  };
}
