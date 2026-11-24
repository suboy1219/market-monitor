import { createContext, useContext } from 'react';

export type ThemeMode = 'dark' | 'light' | 'system';
export type ThemeScheme = 'dark' | 'light';
export interface ThemeColors {
  bg: string; backdrop: string; panel: string; line: string; text: string;
  muted: string; brand: string; up: string; down: string; warning: string;
}

export const palettes: Record<ThemeScheme, ThemeColors> = {
  dark: {
    bg: '#0b1118', backdrop: '#080d13', panel: '#121d28', line: '#233446', text: '#ecf3f9',
    muted: '#91a4b7', brand: '#76e0ca', up: '#f47979', down: '#6ed5af', warning: '#f5c276',
  },
  light: {
    bg: '#f4f7fa', backdrop: '#e7edf3', panel: '#ffffff', line: '#cfdae4', text: '#142536',
    muted: '#52677a', brand: '#006b5c', up: '#b62b36', down: '#08744d', warning: '#8a4f00',
  },
};

export const ThemeContext = createContext<ThemeColors>(palettes.dark);
export const useThemeColors = () => useContext(ThemeContext);
