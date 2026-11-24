import { Appearance } from 'react-native';
import type { ThemeColors, ThemeMode, ThemeScheme } from './theme';

export function syncTheme(mode: ThemeMode, _scheme: ThemeScheme, _colors: ThemeColors) {
  // Also apply the preference to native controls, dialogs and the Android keyboard.
  Appearance.setColorScheme(mode === 'system' ? 'unspecified' : mode);
}
