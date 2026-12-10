import { load } from 'https://lsong.org/scripts/text/yaml.js';

const source = new URL(import.meta.url);
const preset = source.searchParams.get('fallback');
const fallback = preset === 'home' ? '/' : preset === 'start' ? 'https://go.lsong.org/' : null;

async function resolveShortcut() {
  // Every site looks up the rules on Start, not on its own 404 URL.
  const response = await fetch('https://go.lsong.org/shortcuts.yaml');
  if (!response.ok) throw new Error(`Shortcuts request failed: ${response.status}`);
  const { shortcuts } = load(await response.text());
  const name = location.pathname.slice(1).replace(/\/+$/, '');
  if (!shortcuts || !Object.hasOwn(shortcuts, name) || typeof shortcuts[name] !== 'string') return;
  const url = new URL(shortcuts[name]);
  if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
}

let target;
try {
  target = await resolveShortcut();
} catch (error) {
  console.warn('Could not load shortcuts:', error);
}
if (target && target !== location.href) {
  location.replace(target);
} else if (fallback) {
  setTimeout(() => location.replace(fallback), 3000);
}
