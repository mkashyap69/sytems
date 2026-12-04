// Web: also paints the page ground dark before React mounts anything. The fonts are plain files in public/fonts, declared with CSS @font-face (font-display swap), so no JS font loader
// ships and first paint never waits. The family names match FONT_FILES in theme.ts.
import { FONT_FILES } from './theme';

const FILES: [string, string][] = [
  [FONT_FILES.regular, 'Geist_400Regular'],
  [FONT_FILES.medium, 'Geist_500Medium'],
  [FONT_FILES.semibold, 'Geist_600SemiBold'],
  [FONT_FILES.mono, 'GeistMono_400Regular'],
  [FONT_FILES.monoMedium, 'GeistMono_500Medium'],
];

let injected = false;
function inject() {
  if (injected || typeof document === 'undefined') return;
  injected = true;
  const style = document.createElement('style');
  style.setAttribute('data-studio-fonts', '');
  style.textContent = 'html,body{background:#0B0C0F;color-scheme:dark}' + FILES.map(([family, file]) => `@font-face{font-family:"${family}";src:url("/fonts/${file}.ttf") format("truetype");font-display:swap}`).join('');
  document.head.appendChild(style);
}

export function useStudioFonts(): boolean {
  inject();
  return true;
}
