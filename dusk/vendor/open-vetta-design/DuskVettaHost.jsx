import { useEffect, useRef, useState } from 'react';
import { registerDesignShortcut, useTranslation } from './host-sdk.jsx';
import { BridgeHub } from './src/canvas/bridge-client';
import { DesignCanvas } from './src/canvas/DesignCanvas';
import { InteractionView } from './src/interaction/InteractionView';
import { NotesStore } from './src/notes/notes-store';
import { useNotesVisibility } from './src/notes/notes-visibility';
import { setPluginCtx } from './src/plugin-context';
import { DesignSession } from './src/vetd/design-session';
import './src/style.css';

export async function designRequest(request) {
  const result = await window.electronAPI.vettaDesign(request);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

function scopedHost(lease, notify) {
  const root = `/dusk-design/${lease}`;
  const keyOf = (entry) => {
    if (entry === root) return '';
    if (typeof entry !== 'string' || !entry.startsWith(`${root}/`)) throw new Error('设计条目不在打开的稿件中。');
    return entry.slice(root.length + 1);
  };
  const call = (action, data = {}) => designRequest({ action, lease, ...data });
  const file = (action, entry, data) => call(action, { key: keyOf(entry), ...data });
  const list = async (action, entry) => (await file(action, entry)).map((item) => ({ ...item, path: `${root}/${item.path}` }));
  return {
    root,
    fs: {
      readFile: (entry) => file('read', entry),
      readBinaryFile: (entry) => file('binary', entry),
      readDir: (entry) => list('directory', entry),
      listFilesRecursive: (entry) => list('scan', entry),
      stat: (entry) => file('stat', entry),
      writeFile: (entry, content, encoding) => file('write', entry, { content, encoding: encoding === 'base64' ? encoding : undefined }),
      createDirectory: (entry) => file('mkdir', entry),
      delete: (entry) => file('remove', entry),
      saveAs: (name, content) => call('save', { name, content }),
      watchDirectory(entry, listener) {
        let first;
        let active = true;
        let busy = false;
        const timer = window.setInterval(async () => {
          if (busy) return;
          busy = true;
          try {
            const next = (await file('stat', entry))?.mtimeMs;
            if (active && first !== undefined && first !== next) listener(entry);
            first = next;
          } catch { /* disposed or unavailable */ }
          finally { busy = false; }
        }, 1000);
        return { dispose: () => { active = false; window.clearInterval(timer); } };
      },
    },
    history: ({ dir, ...request }) => {
      if (keyOf(dir) !== '') throw new Error('版本记录不属于这份设计。');
      return call('history', { request });
    },
    ui: {
      notify,
      registerShortcutScope: registerDesignShortcut,
      openExternal: async () => { throw new Error('设计只在暮色内预览。'); },
      copyImage: async (data) => {
        const response = await fetch(data);
        const blob = await response.blob();
        await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      },
    },
    i18n: { locale: 'zh' },
    conversation: {
      on: () => ({ dispose() {} }),
      createSession: async () => { throw new Error('此版本未接入批注自动派发。'); },
      sendPrompt: async () => { throw new Error('此版本未接入批注自动派发。'); },
    },
  };
}

function Runtime({ lease, rasterKey, session, notes, designs, current, onSelect, onReturn, onRefresh, memory,renderReview }) {
  const { t } = useTranslation();
  const [position] = useState(() => memory?.position?.id === current ? memory.position : {id: current});
  const [interacting, setInteracting] = useState(Boolean(position.interaction && session.manifest.frames.length));
  const [interactionMounted, setInteractionMounted] = useState(interacting);
  useEffect(() => {
    position.interaction = interacting;
    if (memory) memory.position = position;
  }, [memory, position, interacting]);
  const [bridge] = useState(() => new BridgeHub());
  const captureRef = useRef(null);
  const resolveNoteElementsRef = useRef(null);
  const visibility = useNotesVisibility();
  const toggle = <div className="flex h-8 shrink-0 items-center rounded-full border border-border bg-popover p-0.5" role="group" aria-label={t('interaction.toggle.label')}>
    {['design', 'interaction'].map((mode) => (
      <button key={mode} type="button" aria-pressed={(mode === 'interaction') === interacting} disabled={mode === 'interaction' && !session.manifest.frames.length}
        onClick={() => { if (mode === 'interaction') setInteractionMounted(true); setInteracting(mode === 'interaction'); }}
        className={`h-7 rounded-full px-3 text-xs font-medium ${(mode === 'interaction') === interacting ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
        {t(`interaction.toggle.${mode}`)}
      </button>
    ))}
  </div>;
  // 稿件操作独占一行，侧栏收窄时不会与画布右上角的工具重叠。
  const documentBar = <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-1">
    <select aria-label={t('canvas.picker.label')} value={current} onChange={(event) => onSelect(event.target.value)} className="h-7 min-w-0 flex-1 truncate rounded-md border-none bg-transparent px-1 text-sm font-medium text-foreground hover:bg-accent">
      {designs.map((design) => <option key={design.id} value={design.id}>{design.relativePath}</option>)}
    </select>
    <button type="button" className="shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent" onClick={onRefresh}>重新载入</button>
    <button type="button" className="shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent" onClick={onReturn}>返回列表</button>
  </div>;
  return <div className="flex h-full min-h-0 flex-col">
    {documentBar}
    {renderReview?.({lease,notes})}
    <div className="relative min-h-0 flex-1">
      <div className="absolute inset-0" style={{ visibility: interacting ? 'hidden' : 'visible' }}>
        <DesignCanvas position={position} session={session} rasterKey={rasterKey} notes={notes} cwd={null} port={lease} bridge={bridge}
          onEngineUnavailable={onRefresh} captureRef={captureRef} suspended={interacting} resolveNoteElementsRef={resolveNoteElementsRef}
          notesVisible={visibility.visible} showNotes={visibility.show} onToggleNotes={visibility.toggle} titleSlot={null} modeToggle={toggle} />
      </div>
      {interactionMounted && <InteractionView position={position} port={lease} session={session} active={interacting} trailingSlot={toggle} />}
    </div>
  </div>;
}

export function DuskVettaHost({ sessionId, designs, current, onSelect, onReturn, memory,renderReview }) {
  const [runtime, setRuntime] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = () => setAttempt((value) => value + 1);
  useEffect(() => {
    let active = true;
    let lease;
    let session;
    let notes;
    setRuntime(null);
    setError('');
    setNotice('');
    void (async () => {
      const opened = await designRequest({ action: 'open', sessionId, designId: current });
      lease = opened.lease;
      if (!active) { await designRequest({ action: 'close', lease }); return; }
      const host = scopedHost(lease, ({ message }) => { if (active) setNotice(message); });
      setPluginCtx(host);
      session = new DesignSession(host, host.root);
      notes = new NotesStore(host.fs, session.dirPath);
      const [, , preview] = await Promise.all([session.open(), notes.load(), designRequest({ action: 'build', lease })]);
      if (active) setRuntime({ lease, session, notes, rasterKey: preview?.rasterKey });
    })().catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : '设计稿加载失败。'); });
    return () => {
      active = false;
      session?.dispose();
      notes?.dispose();
      if (lease) void designRequest({ action: 'close', lease }).catch(() => undefined);
    };
  }, [sessionId, current, attempt]);
  return (
    <section aria-label="Vetta 设计画布" className="dusk-vetta-host relative min-h-0 min-w-0 flex-1 overflow-hidden">
      {runtime && !error ? <Runtime key={runtime.lease} {...runtime} memory={memory} designs={designs} current={current} onSelect={onSelect} onReturn={onReturn} onRefresh={refresh} renderReview={renderReview} /> : (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
          <p role={error ? 'alert' : 'status'}>{error || '正在用 Vetta 引擎加载设计稿…'}</p>
          {error && <button type="button" className="rounded-md border border-border px-4 py-2" onClick={refresh}>重试</button>}
          <button type="button" className="rounded-md border border-border px-4 py-2" onClick={onReturn}>返回列表</button>
        </div>
      )}
      {notice && <button type="button" className="absolute bottom-5 right-4 z-50 max-w-[18rem] rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-lg" onClick={() => setNotice('')} title="关闭提示">{notice}</button>}
    </section>
  );
}
