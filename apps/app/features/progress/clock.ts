// The app's clock. Tests move time forward with a stored offset (web only), set either through the
// `?clockOffsetMs=` query parameter or the localStorage key below. Game logic never reads this directly:
// it receives `now` as an argument.
const OFFSET_KEY = 'stackopolis.dev.clockOffsetMs';

function readOffset(): number {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return 0;
    const q = new URLSearchParams(window.location?.search ?? '').get('clockOffsetMs');
    if (q !== null && Number.isFinite(Number(q))) localStorage.setItem(OFFSET_KEY, q);
    const v = Number(localStorage.getItem(OFFSET_KEY) ?? 0);
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

let offset: number | null = null;
export function appNow(): number {
  offset ??= readOffset();
  return Date.now() + offset;
}
