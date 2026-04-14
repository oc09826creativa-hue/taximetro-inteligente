
import type { AppSettings } from './types';

export const DEFAULT_SETTINGS: AppSettings = {
  initialFare: 25.00,
  partialFare: 2.50,
  stepMeters: 250,    // Cobrar cada 250 metros
  stepSeconds: 45,    // O cada 45 segundos
  nightExtraPercentage: 20, // 20% más caro de noche
  autoNightMode: false,
  nightStartTime: '22:00',
  nightEndTime: '06:00',
  keepScreenOn: true,
};

export const STORAGE_KEY = 'taximetro_config_v2';
