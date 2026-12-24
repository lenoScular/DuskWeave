import type { MindAction, MindSnapshot } from '@shared/mind';
import { useCallback, useEffect, useRef, useState } from 'react';

export function useMind(id: string, enabled = true) {
  const [data, setData] = useState<MindSnapshot>();
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const run = useCallback(
    async (action: MindAction) => {
      const current = ++seq.current;
      if (action.op !== 'read') setWaiting(true);
      setError('');
      try {
        const result = await window.electronAPI.agent.mind({ id, ...action });
        if (current !== seq.current) return;
        if (result.ok) {
          setData(result.value);
          return result.value;
        }
        setError(result.error);
      } catch {
        if (current === seq.current) setError('无法访问会话记忆。');
      } finally {
        if (current === seq.current) setWaiting(false);
      }
    },
    [id]
  );
  useEffect(() => {
    if (enabled) void run({ op: 'read' });
    return () => {
      seq.current++;
    };
  }, [enabled, run]);
  useEffect(() => {
    if (!enabled || waiting || !(data?.pending || data?.state.queued)) return;
    const timer = setTimeout(() => void run({ op: 'read' }), 1800);
    return () => clearTimeout(timer);
  }, [data, enabled, run, waiting]);
  return { data, run, waiting, error };
}
export type MindController = ReturnType<typeof useMind>;
