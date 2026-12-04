import { useEffect } from 'react';
import zh from './locales/zh.json';

function translate(key, options = {}) {
  return (zh[key] ?? key).replace(/{{\s*(\w+)\s*}}/g, (text, name) => options[name] ?? text);
}
const translation = { t: translate };
export function useTranslation() { return translation; }

export function usePluginShortcutScope(register, scope) {
  useEffect(() => {
    return register(scope)?.dispose;
  }, [register, scope]);
}

export async function readJsonFile(fs, key) {
  try { return JSON.parse((await fs.readFile(key)).content); }
  catch { return null; }
}

export function registerDesignShortcut(scope) {
  const listener = (event) => {
    if (event.defaultPrevented || event.isComposing || scope.enabled?.() === false) return;
    const shell = document.querySelector('.dusk-vetta-host:not([hidden])');
    const active = document.activeElement;
    if (!shell || !active || !shell.checkVisibility() || !shell.contains(active)) return;
    if (active.closest('input, textarea, select, [contenteditable=true]')) return;
    const key = `${event.metaKey || event.ctrlKey ? 'mod+' : ''}${event.shiftKey ? 'shift+' : ''}${event.key.toLowerCase()}`;
    const binding = scope.bindings.find((item) => item.key === key);
    if (!binding || event.altKey) return;
    event.preventDefault();
    binding.run();
  };
  window.addEventListener('keydown', listener);
  return { dispose: () => window.removeEventListener('keydown', listener) };
}
