import { readImageFacts } from '@shared/secretary/imageBytes';
import { Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useSettingsStore } from '@/stores/settings';
import type { ArtPatch, ImageSlot, RosterArt } from './duskRosterStorage';
import { sensitiveRoleText } from './duskRosterText';

// 缺少本地专用出口时只禁用生图；不通过会话、通用 IPC 或供应商直连绕行。
function imageGenerator() {
  return window.electronAPI?.duskRoster?.generateImage;
}

const titles = { avatar: '头像', portrait: '简介照' };
const slots = ['avatar', 'portrait'] as const;

// 不信文件后缀、MIME 或模型返回的尺寸；解码前限量，重绘去除元数据和原始载荷。
async function raster(slot: ImageSlot, file: Blob) {
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('Invalid size');
  const facts = readImageFacts(new Uint8Array(await file.arrayBuffer()));
  if (
    !facts?.width ||
    !facts.height ||
    facts.width * facts.height > 32_000_000 ||
    facts.mimeType !== file.type ||
    facts.format === 'gif'
  )
    throw new Error('Invalid image');
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = slot === 'avatar' ? 384 : 640;
    canvas.height = slot === 'avatar' ? 384 : 800;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    const data = canvas.toDataURL('image/webp', 0.88);
    if (!data.startsWith('data:image/webp;base64,') || data.length > 1_048_576)
      throw new Error('Cannot encode');
    return data;
  } finally {
    image.close();
  }
}

export function DuskRosterImages({
  original,
  saved,
  patch,
  description,
  onChange,
  onLock,
}: {
  original?: RosterArt;
  saved?: RosterArt;
  patch: ArtPatch;
  description: string;
  onChange: (patch: ArtPatch) => void;
  onLock: (locked: boolean) => void;
}) {
  const model = useSettingsStore((state) => state.imageGenerationModel);
  const disabled = useSettingsStore((state) =>
    state.disabledBuiltinTools?.includes('image_generation')
  );
  const generate = imageGenerator();
  const [confirm, setConfirm] = useState<{ slot: ImageSlot; text: string }>();
  const [candidate, setCandidate] = useState<{ slot: ImageSlot; src: string }>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const running = useRef(false);
  const unavailable = disabled
    ? '生图工具已关闭'
    : !model
      ? '暂无可用的生图模型'
      : !generate
        ? '此版本未接入名册生图'
        : '';

  function dismiss() {
    setCandidate(undefined);
    setConfirm(undefined);
    setError('');
    onLock(false);
  }

  async function prepare(slot: ImageSlot, file?: File) {
    if (running.current) return;
    if (!file && (!confirm || unavailable || !generate || !model || !confirm.text.trim())) return;
    if (!file && confirm && sensitiveRoleText(confirm.text)) {
      setError('描述中可能含有密钥或图片数据，请移除后重试。未发送给模型。');
      return;
    }
    running.current = true;
    setBusy(`${file ? '正在读取' : '正在生成'}${titles[slot]}…`);
    setError('');
    onLock(true);
    try {
      if (file) {
        const src = await raster(slot, file);
        onChange({ ...patch, [slot]: src });
        onLock(false);
      } else if (confirm && model && generate) {
        const result = await generate({
          slot,
          description: confirm.text.trim(),
          confirmed: true,
          providerId: model.providerId,
          modelId: model.modelId,
        });
        if (!result.ok || !(result.bytes instanceof Uint8Array))
          throw new Error('Unavailable image');
        const src = await raster(slot, new Blob([result.bytes], { type: result.mimeType }));
        setCandidate({ slot, src });
      }
    } catch {
      onLock(false);
      setError(
        file
          ? '图片无法读取。请选择 20 MB 以内的 PNG、JPEG 或 WebP。'
          : '未取得可用的图片，原图已保留。请检查生图模型，重试可能再次计费。'
      );
    } finally {
      running.current = false;
      setConfirm(undefined);
      setBusy('');
    }
  }

  return (
    <section className="dusk-editor-fields dusk-roster-assist" aria-label="身份图片">
      <div className="dusk-editor-wide">
        <strong>身份图片</strong>
        <p className="dusk-roster-muted">
          {unavailable || `生图模型：${model?.modelId}`} · 保存档案后仅存本机
        </p>
      </div>
      {slots.map((slot) => {
        const title = titles[slot];
        const custom = patch[slot] === undefined ? saved?.[slot] : patch[slot];
        const src = custom || original?.[slot];
        return (
          <fieldset
            key={slot}
            disabled={Boolean(busy || candidate || confirm)}
            className="dusk-roster-picture"
          >
            {src ? <img alt={`${title}预览`} src={src} /> : <span>暂无{title}</span>}
            <div className="min-w-0 space-y-1">
              <p>
                {title} <small>{slot === 'avatar' ? '1:1' : '4:5'}</small>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="dusk-roster-text cursor-pointer focus-within:underline">
                  上传
                  <input
                    type="file"
                    className="sr-only"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label={`上传${title}`}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void prepare(slot, file);
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="dusk-roster-text disabled:opacity-50"
                  disabled={Boolean(unavailable)}
                  onClick={() => {
                    setError('');
                    onLock(true);
                    setConfirm({
                      slot,
                      text: sensitiveRoleText(description) ? '' : description.slice(0, 300),
                    });
                  }}
                >
                  生成{title}
                </button>
                {custom && (
                  <button
                    type="button"
                    className="dusk-roster-text"
                    aria-label={`移除${title}`}
                    onClick={() => {
                      setError('');
                      onChange({ ...patch, [slot]: null });
                    }}
                  >
                    移除
                  </button>
                )}
              </div>
            </div>
          </fieldset>
        );
      })}
      {busy ? (
        <p className="dusk-editor-wide flex items-center gap-2" role="status">
          <Loader2 className="size-4 animate-spin" />
          {busy}
        </p>
      ) : confirm ? (
        <div className="dusk-editor-wide space-y-2">
          <label>
            生成{titles[confirm.slot]}的描述
            <textarea
              rows={2}
              maxLength={300}
              value={confirm.text}
              onChange={(event) => setConfirm({ ...confirm, text: event.target.value })}
            />
          </label>
          <p className="text-warning text-xs">
            只发送以上描述生成一张图片，可能产生费用。关闭编辑器不会撤销已发出的请求。
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              className="dusk-roster-secondary"
              disabled={Boolean(unavailable) || !confirm.text.trim()}
              onClick={() => void prepare(confirm.slot)}
            >
              确认生成
            </button>
            <button type="button" className="dusk-roster-text" onClick={dismiss}>
              返回编辑
            </button>
          </div>
        </div>
      ) : (
        candidate && (
          <div className="dusk-editor-wide flex flex-wrap items-center gap-3">
            <img
              src={candidate.src}
              alt={`候选${titles[candidate.slot]}`}
              className="max-h-52 max-w-full rounded-lg"
            />
            <button
              type="button"
              className="dusk-roster-primary"
              onClick={() => {
                onChange({ ...patch, [candidate.slot]: candidate.src });
                dismiss();
              }}
            >
              选用{titles[candidate.slot]}
            </button>
            <button type="button" className="dusk-roster-secondary" onClick={dismiss}>
              放弃图片
            </button>
          </div>
        )
      )}
      {error && (
        <p role="alert" className="dusk-editor-wide dusk-start-error">
          {error}
        </p>
      )}
    </section>
  );
}
