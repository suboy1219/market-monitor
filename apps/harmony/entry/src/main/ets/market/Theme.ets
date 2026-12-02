import { common, ConfigurationConstant } from '@kit.AbilityKit';
import { preferences } from '@kit.ArkData';

export async function readTheme(context: common.Context): Promise<string> {
  const store = await preferences.getPreferences(context, { name: 'market_monitor_appearance' });
  return await store.get('theme_v1', 'light') === 'dark' ? 'dark' : 'light';
}

export async function saveTheme(context: common.Context, mode: string): Promise<void> {
  if (mode !== 'light' && mode !== 'dark') throw new Error('请选择亮色或暗色');
  const store = await preferences.getPreferences(context, { name: 'market_monitor_appearance' });
  const previous = await store.get('theme_v1', 'light');
  try {
    await store.put('theme_v1', mode);
    await store.flush();
  } catch {
    // Undo the cached put too, so a later flush cannot commit a failed choice.
    await store.put('theme_v1', previous);
    throw new Error('主题保存失败，请重试');
  }
}

export function applyTheme(context: common.Context, mode: string): void {
  context.getApplicationContext().setColorMode(mode === 'dark'
    ? ConfigurationConstant.ColorMode.COLOR_MODE_DARK : ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT);
  AppStorage.setOrCreate('marketTheme', mode === 'dark' ? 'dark' : 'light');
}
