export enum TariffMode {
  DAY = 'DAY',
  NIGHT = 'NIGHT'
}

export interface AppSettings {
  initialFare: number;      // Cargo inicial (Banderazo)
  partialFare: number;      // Cuánto cobrar en cada salto
  stepMeters: number;       // Cada cuántos metros cobrar
  stepSeconds: number;      // Cada cuántos segundos cobrar
  nightExtraPercentage: number; // % extra para horario nocturno
  autoNightMode: boolean;   // Cambiar a tarifa nocturna automáticamente
  nightStartTime: string;   // Hora de inicio (ej. "22:00")
  nightEndTime: string;     // Hora de fin (ej. "06:00")
  keepScreenOn: boolean;    // Mantener la pantalla encendida
}

export interface TripData {
  isActive: boolean;
  startTime: number | null;
  elapsedTime: number;      // Segundos totales
  distance: number;         // Kilómetros totales
  totalFare: number;        // Pesos acumulados
  
  // Acumuladores para el siguiente salto
  metersSinceLastCharge: number;
  secondsSinceLastCharge: number;
  
  lastPosition: { lat: number; lng: number; timestamp: number } | null;
}

export interface TripRecord {
  id: string;
  date: number;
  duration: number;
  distance: number;
  fare: number;
  tariffMode: TariffMode;
}
