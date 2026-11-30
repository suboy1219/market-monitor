import { Platform } from 'react-native';

// Browser uses its same-origin API. Native uses this stable cache identity and
// marketClient.native.ts fetches public HTTPS sources directly on the phone.
export const MARKET_DATA_SOURCE = Platform.OS === 'web'
  ? (globalThis as { location?: { origin: string } }).location?.origin || 'http://127.0.0.1:4173'
  : 'native:public-https:v1';
