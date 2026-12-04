// Geist (text) and Geist Mono (numbers). The .ttf files are assets, not JS: Metro emits them as files and expo-font
// registers them (on web as @font-face rules with font-display swap), so first paint never waits for them.
import { useFonts } from 'expo-font';
import { Platform } from 'react-native';
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular';
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium';
import { Geist_600SemiBold } from '@expo-google-fonts/geist/600SemiBold';
import { GeistMono_400Regular } from '@expo-google-fonts/geist-mono/400Regular';
import { GeistMono_500Medium } from '@expo-google-fonts/geist-mono/500Medium';

const FONT_MAP = { Geist_400Regular, Geist_500Medium, Geist_600SemiBold, GeistMono_400Regular, GeistMono_500Medium };

/** True once the fonts are ready (or failed: the system fallback stack then stays). Web never waits. */
export function useStudioFonts(): boolean {
  const [loaded, error] = useFonts(FONT_MAP);
  return Platform.OS === 'web' || loaded || !!error;
}
