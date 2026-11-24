import type { ThemeColors, ThemeMode, ThemeScheme } from './theme';

type BrowserElement = { style: { backgroundColor: string; colorScheme?: string } };
type BrowserDocument = {
  documentElement: BrowserElement; body: BrowserElement;
  getElementById(id: string): BrowserElement | null;
  querySelector(selector: string): { setAttribute(name: string, value: string): void } | null;
};

export function syncTheme(_mode: ThemeMode, scheme: ThemeScheme, colors: ThemeColors) {
  const document = (globalThis as { document?: BrowserDocument }).document;
  if (!document) return;
  document.documentElement.style.colorScheme = scheme;
  document.documentElement.style.backgroundColor = colors.backdrop;
  document.body.style.backgroundColor = colors.backdrop;
  const root = document.getElementById('root');
  if (root) root.style.backgroundColor = colors.bg;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.bg);
}
