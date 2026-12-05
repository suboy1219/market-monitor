import { rpc } from './bridge';
export default {
  getItem: (key: string): Promise<string | null> => rpc('storage.get', { key }),
  setItem: (key: string, value: string): Promise<void> => rpc('storage.set', { key, value }),
  multiGet: (keys: string[]): Promise<[string, string | null][]> => rpc('storage.multiGet', { keys }),
  multiRemove: (keys: string[]): Promise<void> => rpc('storage.remove', { keys }),
};
