import { ArchiveRestore, Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '@/components/ui/menu';
import { useSessionsStore } from '@/stores/sessions';
import { flushElectronPersist } from '@/stores/settings/storage';

type Action = 'rename' | 'delete';

export function DuskSessionActions({
  id,
  title,
  scope,
  scratch,
  worktree,
  archived,
  onDeleted,
}: {
  id: string;
  title: string;
  scope: string;
  scratch: boolean;
  worktree: boolean;
  archived: boolean;
  onDeleted: () => void;
}) {
  const [action, setAction] = useState<Action>();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const working = useRef(false);
  const input = useRef<HTMLInputElement | null>(null);
  const cancelDelete = useRef<HTMLButtonElement | null>(null);

  function open(next: Action) {
    setError('');
    setName(title);
    setAction(next);
  }

  function close() {
    if (!working.current) setAction(undefined);
  }

  async function confirmDelete() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      const wasActive = useSessionsStore.getState().activeId === id;
      const problem = await useSessionsStore.getState().deleteConversation(id);
      if (problem) {
        setError(problem);
        return;
      }
      setAction(undefined);
      if (wasActive) onDeleted();
    } catch {
      setError('删除会话失败，请重试。');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Menu>
        <MenuTrigger
          type="button"
          className="dusk-history-tool"
          title="会话操作"
          aria-label={`会话操作：${title}`}
        >
          <Ellipsis size={16} aria-hidden="true" />
        </MenuTrigger>
        <MenuPopup align="end" className="w-40">
          {archived && (
            <MenuItem
              onClick={() => {
                const sessions = useSessionsStore.getState();
                if (sessions.conversations[id]?.archived) sessions.toggleArchiveConversation(id);
              }}
            >
              <ArchiveRestore aria-hidden="true" />
              恢复到会话列表
            </MenuItem>
          )}
          <MenuItem onClick={() => open('rename')}>
            <Pencil aria-hidden="true" />
            重命名
          </MenuItem>
          <MenuItem variant="destructive" onClick={() => open('delete')}>
            <Trash2 aria-hidden="true" />
            删除会话
          </MenuItem>
        </MenuPopup>
      </Menu>
      {action === 'rename' && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) close();
          }}
        >
          <DialogPopup initialFocus={input} className="sm:max-w-[448px]">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!name.trim() || working.current) return;
                working.current = true;
                setBusy(true);
                setError('');
                useSessionsStore.getState().renameConversation(id, name);
                void flushElectronPersist()
                  .then(() => setAction(undefined))
                  .catch(() => setError('无法保存新名称，请重试。'))
                  .finally(() => {
                    working.current = false;
                    setBusy(false);
                  });
              }}
            >
              <DialogHeader>
                <DialogTitle>重命名会话</DialogTitle>
                <DialogDescription>{scope}</DialogDescription>
              </DialogHeader>
              <DialogPanel bare>
                <label className="grid gap-2">
                  会话名称
                  <Input
                    ref={input}
                    value={name}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={80}
                    required
                  />
                </label>
                {error && (
                  <p role="alert" className="mt-3 text-destructive">
                    {error}
                  </p>
                )}
              </DialogPanel>
              <DialogFooter variant="bare">
                <Button type="button" variant="outline" onClick={close} disabled={busy}>
                  取消
                </Button>
                <Button type="submit" disabled={busy || !name.trim()}>
                  保存名称
                </Button>
              </DialogFooter>
            </form>
          </DialogPopup>
        </Dialog>
      )}
      {action === 'delete' && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) close();
          }}
        >
          <AlertDialogPopup initialFocus={cancelDelete} className="sm:max-w-[448px]">
            <AlertDialogHeader>
              <AlertDialogTitle>删除会话？</AlertDialogTitle>
              <AlertDialogDescription className="break-words">
                「{title}」<span className="block">{scope}</span>
                <span className="mt-2 block">
                  删除后无法恢复这场会话。其他会话和项目主目录不会被删除。
                </span>
                {scratch && <span className="block">此会话自己的临时文件也会删除。</span>}
                {worktree && (
                  <span className="block">
                    不再被其他会话使用的隔离工作树会清理，有未保存成果时会阻止删除。
                  </span>
                )}
              </AlertDialogDescription>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </AlertDialogHeader>
            <AlertDialogFooter variant="bare">
              <Button
                ref={cancelDelete}
                type="button"
                variant="outline"
                onClick={close}
                disabled={busy}
              >
                取消
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => void confirmDelete()}
                disabled={busy}
              >
                {busy ? '正在删除…' : '确认删除'}
              </Button>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      )}
    </>
  );
}
