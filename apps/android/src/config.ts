import { Platform } from 'react-native';

// Public service location only; keep credentials on the server.
// Replace the emulator development address with the deployed HTTPS service before release.
export const MARKET_API_URL = Platform.OS === 'web'
  ? (globalThis as { location?: { origin: string } }).location?.origin || 'http://127.0.0.1:4173'
  : 'http://10.0.2.2:8787';
