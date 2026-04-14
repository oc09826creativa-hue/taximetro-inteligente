import { useState, useEffect, useRef, type FC } from 'react';
import { TariffMode } from './types';
import type { AppSettings, TripData, TripRecord } from './types';
import { DEFAULT_SETTINGS, STORAGE_KEY } from './constants';
import { calculateDistance } from './utils/geoUtils';
import SettingsModal from './components/SettingsModal';
import HistoryModal from './components/HistoryModal';

const App: FC = () => {
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : DEFAULT_SETTINGS;
  });
  
  const [tariffMode, setTariffMode] = useState<TariffMode>(TariffMode.DAY);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);

  // Efecto para manejar el Modo Nocturno Automático
  useEffect(() => {
    if (!settings.autoNightMode) return;

    const checkTimeAndSetMode = () => {
      const now = new Date();
      const currentMinutes = now.getHours() * 60 + now.getMinutes();

      const [startH, startM] = settings.nightStartTime.split(':').map(Number);
      const startMinutes = startH * 60 + startM;

      const [endH, endM] = settings.nightEndTime.split(':').map(Number);
      const endMinutes = endH * 60 + endM;

      let isNight = false;
      if (startMinutes < endMinutes) {
        isNight = currentMinutes >= startMinutes && currentMinutes <= endMinutes;
      } else {
        // Cruza la medianoche
        isNight = currentMinutes >= startMinutes || currentMinutes <= endMinutes;
      }

      setTariffMode(isNight ? TariffMode.NIGHT : TariffMode.DAY);
    };

    // Revisar inmediatamente
    checkTimeAndSetMode();

    // Revisar cada minuto
    const interval = setInterval(checkTimeAndSetMode, 60000);
    return () => clearInterval(interval);
  }, [settings.autoNightMode, settings.nightStartTime, settings.nightEndTime]);
  const [gpsCoords, setGpsCoords] = useState<{lat: number, lng: number} | null>(null);
  const [gpsPointsCount, setGpsPointsCount] = useState(0);
  const [gpsError, setGpsError] = useState<string | null>(null);
  
  const [trip, setTrip] = useState<TripData>({
    isActive: false,
    startTime: null,
    elapsedTime: 0,
    distance: 0,
    totalFare: 0,
    metersSinceLastCharge: 0,
    secondsSinceLastCharge: 0,
    lastPosition: null,
  });
  
  const [showSettings, setShowSettings] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [tripHistory, setTripHistory] = useState<TripRecord[]>(() => {
    const saved = localStorage.getItem('taximetro_history');
    return saved ? JSON.parse(saved) : [];
  });

  const timerId = useRef<number | null>(null);
  const watchId = useRef<number | null>(null);
  const noSleepVideo = useRef<HTMLVideoElement | null>(null);
  const wakeLockRef = useRef<any>(null);

  useEffect(() => {
    // Crear video invisible para forzar la pantalla encendida (Fallback para iOS/Iframes)
    const video = document.createElement('video');
    video.setAttribute('playsinline', 'true');
    video.setAttribute('muted', 'true');
    video.setAttribute('loop', 'true');
    video.setAttribute('disablePictureInPicture', 'true');
    video.style.position = 'absolute';
    video.style.width = '1px';
    video.style.height = '1px';
    video.style.opacity = '0';
    video.style.pointerEvents = 'none';
    video.muted = true;
    // MP4 transparente de 1x1 pixel
    video.src = 'data:video/mp4;base64,AAAAHGZ0eXBpc29tAAACAGlzb21pc28yYXZjMQAAAAhmcmVlAAAAG21kYXQAAAGzABAHAAABthAA//7wAAAAAAAAAAAAAAAAAAAAAAAWbW9vdgAAAGxtdmhkAAAAAM8Qz/3PEM/9AAACWAAAAAEAAAEAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAAkdHJhawAAAFx0a2hkAAAAAc8Qz/3PEM/9AAAAAQAAAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAEAAAABAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAABAAAAAQABAAAAAAABzG1kaWEAAAAgbWRoZAAAAADPEM/9zxDP/QAAAlgAAAABAAAAAQAAAAAAAAB1aGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAAAo21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAJNzdGJsAAAALnN0c2QAAAAAAAAAAQAAAB5hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAEAAAABAAAAABj//wAAABBzdHRzAAAAAAAAAAEAAAABAAAAAQAAABxzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAAAUc3RzejAAAAAAAAAAAAAAAQAAABRzdGNvAAAAAAAAAAEAAAAwAAAAGHN0c3MAAAAAAAAAAQAAAAEAAAAB';
    
    document.body.appendChild(video);
    noSleepVideo.current = video;

    return () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
      if (video.parentNode) {
        video.parentNode.removeChild(video);
      }
      if (wakeLockRef.current) {
        try { wakeLockRef.current.release(); } catch(e) {}
      }
    };
  }, []);

  const enableScreenLockSync = () => {
    if (!settings.keepScreenOn) return;
    
    if (noSleepVideo.current && noSleepVideo.current.paused) {
      noSleepVideo.current.play().catch(() => {
        // Silenciar error si el navegador bloquea el autoplay
      });
    }
  };

  const enableWakeLockAsync = async () => {
    if (!settings.keepScreenOn) return;
    
    if (wakeLockRef.current && !wakeLockRef.current.released) return;

    if ('wakeLock' in navigator) {
      try {
        wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
      } catch (err) {
        // Silenciar el error de política de permisos (común en iframes)
        console.log("WakeLock nativo no disponible, usando video de respaldo.");
      }
    }
  };

  const disableScreenLock = () => {
    if (noSleepVideo.current) {
      noSleepVideo.current.pause();
    }
    if (wakeLockRef.current) {
      try { wakeLockRef.current.release(); } catch(e) {}
      wakeLockRef.current = null;
    }
  };

  // Re-adquirir el bloqueo si la app pasa a segundo plano y vuelve
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && settings.keepScreenOn) {
        enableScreenLockSync();
        enableWakeLockAsync();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [settings.keepScreenOn]);

  // Activar/Desactivar cuando cambia la configuración
  useEffect(() => {
    if (settings.keepScreenOn) {
      enableScreenLockSync();
      enableWakeLockAsync();
    } else {
      disableScreenLock();
    }
  }, [settings.keepScreenOn]);

  // Intentar activar en cualquier interacción del usuario (necesario si la app carga con la opción activa)
  useEffect(() => {
    const handleInteraction = () => {
      if (settings.keepScreenOn) {
        enableScreenLockSync();
        enableWakeLockAsync();
      }
    };
    document.addEventListener('click', handleInteraction);
    document.addEventListener('touchstart', handleInteraction, { passive: true });
    return () => {
      document.removeEventListener('click', handleInteraction);
      document.removeEventListener('touchstart', handleInteraction);
    };
  }, [settings.keepScreenOn]);

  const isNightTime = () => {
    return tariffMode === TariffMode.NIGHT;
  };

  const processChargeStep = (prev: TripData) => {
    const isNight = isNightTime();
    const extra = isNight ? (1 + settings.nightExtraPercentage / 100) : 1;
    
    const shouldCharge = 
      prev.metersSinceLastCharge >= settings.stepMeters || 
      prev.secondsSinceLastCharge >= settings.stepSeconds;

    if (shouldCharge) {
      return {
        ...prev,
        totalFare: prev.totalFare + (settings.partialFare * extra),
        metersSinceLastCharge: 0,
        secondsSinceLastCharge: 0
      };
    }
    return prev;
  };

  const startTrip = () => {
    if (trip.isActive) return;

    const isNight = isNightTime();
    const extra = isNight ? (1 + settings.nightExtraPercentage / 100) : 1;

    setTrip({
      isActive: true,
      startTime: Date.now(),
      elapsedTime: 0,
      distance: 0,
      totalFare: settings.initialFare * extra,
      metersSinceLastCharge: 0,
      secondsSinceLastCharge: 0,
      lastPosition: null,
    });
    setGpsPointsCount(0);

    timerId.current = window.setInterval(() => {
      setTrip((prev: TripData) => {
        const next = {
          ...prev,
          elapsedTime: prev.elapsedTime + 1,
          secondsSinceLastCharge: prev.secondsSinceLastCharge + 1
        };
        return processChargeStep(next);
      });
    }, 1000);

    if (navigator.geolocation) {
      setGpsError(null);
      watchId.current = navigator.geolocation.watchPosition(
        (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          setGpsAccuracy(accuracy);
          setGpsCoords({ lat: latitude, lng: longitude });
          setGpsPointsCount((c: number) => c + 1);
          
          // Aumentamos el umbral a 150m para asegurar que capture datos incluso con mala señal inicial
          if (accuracy > 150) return;

          const now = Date.now();

          setTrip((prev: TripData) => {
            if (!prev.lastPosition) {
              return { ...prev, lastPosition: { lat: latitude, lng: longitude, timestamp: now } };
            }

            const distKm = calculateDistance(
              prev.lastPosition.lat, prev.lastPosition.lng,
              latitude, longitude
            );
            
            const distMeters = distKm * 1000;
            const timeDiffSeconds = (now - prev.lastPosition.timestamp) / 1000;
            const speedMs = timeDiffSeconds > 0 ? distMeters / timeDiffSeconds : 0;

            // Filtros de ruido GPS:
            // 1. Ignorar saltos menores a 3 metros (drift estacionario)
            // 2. Ignorar velocidades imposibles (> 200 km/h = 55 m/s)
            if (distMeters < 3 || speedMs > 55) return prev;

            const next = {
              ...prev,
              distance: prev.distance + distKm,
              metersSinceLastCharge: prev.metersSinceLastCharge + distMeters,
              lastPosition: { lat: latitude, lng: longitude, timestamp: now }
            };
            return processChargeStep(next);
          });
        },
        (err) => {
          console.error("GPS Error:", err);
          let msg = "Error GPS";
          if (err.code === 1) msg = "GPS Denegado";
          if (err.code === 2) msg = "Sin Señal";
          if (err.code === 3) msg = "Timeout GPS";
          setGpsError(msg);
        },
        { 
          enableHighAccuracy: true, 
          maximumAge: 0, 
          timeout: 15000 
        }
      );
    } else {
      setGpsError("GPS no soportado");
    }
  };

  const stopTrip = () => {
    if (timerId.current) clearInterval(timerId.current);
    if (watchId.current !== null) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    
    setTrip((prev: TripData) => {
      // Guardar en historial si hubo movimiento o cobro
      if (prev.distance > 0 || prev.totalFare > settings.initialFare) {
        const newRecord: TripRecord = {
          id: Date.now().toString(),
          date: prev.startTime || Date.now(),
          duration: prev.elapsedTime,
          distance: prev.distance,
          fare: prev.totalFare,
          tariffMode
        };
        const newHistory = [newRecord, ...tripHistory].slice(0, 50); // Guardar últimos 50
        setTripHistory(newHistory);
        localStorage.setItem('taximetro_history', JSON.stringify(newHistory));
      }
      return { ...prev, isActive: false };
    });
    setGpsAccuracy(null);
  };

  const resetTrip = () => {
    stopTrip();
    setTrip({
      isActive: false,
      startTime: null,
      elapsedTime: 0,
      distance: 0,
      totalFare: 0,
      metersSinceLastCharge: 0,
      secondsSinceLastCharge: 0,
      lastPosition: null,
    });
  };

  const saveSettings = (newSettings: AppSettings) => {
    setSettings(newSettings);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newSettings));
    setShowSettings(false);
  };

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    return `${m.toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
  };

  const getGpsStatusColor = () => {
    if (gpsError) return 'bg-red-500';
    if (gpsAccuracy === null) return 'bg-slate-500';
    if (gpsAccuracy < 20) return 'bg-green-500';
    if (gpsAccuracy < 60) return 'bg-yellow-500';
    return 'bg-orange-500';
  };

  const nightModeActive = isNightTime();

  return (
    <div translate="no" className={`fixed inset-0 flex flex-col font-sans transition-colors duration-700 overflow-hidden ${!nightModeActive ? 'bg-zinc-800 text-white' : 'bg-black text-white'}`}>
      
      {/* HEADER */}
      <header className={`px-4 py-3 flex items-center justify-between border-b shrink-0 ${!nightModeActive ? 'bg-zinc-800 border-red-900/50' : 'bg-black border-red-900/50'}`}>
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 bg-yellow-400 rounded-xl flex items-center justify-center text-slate-900 shadow-md border border-black">
            <i className="fas fa-taxi text-xl"></i>
          </div>
          <div>
            <h1 className="text-sm font-black italic tracking-tighter leading-none">TAXÍMETRO ULTRAMEX</h1>
            <div className="flex items-center gap-1.5 mt-0.5">
              <div className={`w-2 h-2 rounded-full ${getGpsStatusColor()} ${trip.isActive ? 'animate-pulse' : ''}`}></div>
              <span className="text-[8px] font-bold opacity-70 uppercase tracking-widest">
                {gpsError ? gpsError : (gpsAccuracy ? `Señal: ±${gpsAccuracy.toFixed(0)}m` : 'Buscando GPS...')}
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          
          <button onClick={() => setShowHistory(true)} className={`w-10 h-10 rounded-full flex items-center justify-center border transition-colors ${!nightModeActive ? 'hover:bg-zinc-700 border-red-900/50 text-red-400' : 'hover:bg-red-900/30 border-red-900/50 text-red-400'}`}>
            <i className="fas fa-history text-lg"></i>
          </button>
          <button onClick={() => setShowSettings(true)} className={`w-10 h-10 rounded-full flex items-center justify-center border transition-colors ${!nightModeActive ? 'hover:bg-zinc-700 border-red-900/50 text-red-400' : 'hover:bg-red-900/30 border-red-900/50 text-red-400'}`}>
            <i className="fas fa-cog text-lg"></i>
          </button>
        </div>
      </header>

      {/* METER DISPLAY */}
      <main className="flex-1 p-3 flex flex-col items-center justify-start gap-3 overflow-y-auto">
        
        {/* TARIFF TOGGLE */}
        {!trip.isActive && (
          <div className={`flex p-1 rounded-2xl w-full max-w-[280px] shrink-0 mt-2 shadow-inner ${!nightModeActive ? 'bg-zinc-900 border border-red-900/30' : 'bg-zinc-900 border border-red-900/20'}`}>
            <button 
              onClick={() => {
                setTariffMode(TariffMode.DAY);
                if (settings.autoNightMode) saveSettings({...settings, autoNightMode: false});
              }}
              className={`flex-1 py-2 rounded-xl flex items-center justify-center gap-2 text-xs font-black transition-all ${!nightModeActive ? 'bg-red-600 shadow-md text-white' : 'text-zinc-500 hover:text-red-400'}`}
            >
              <i className="fas fa-sun"></i> DÍA
            </button>
            <button 
              onClick={() => {
                setTariffMode(TariffMode.NIGHT);
                if (settings.autoNightMode) saveSettings({...settings, autoNightMode: false});
              }}
              className={`flex-1 py-2 rounded-xl flex items-center justify-center gap-2 text-xs font-black transition-all ${nightModeActive ? 'bg-red-700 shadow-[0_0_10px_rgba(185,28,28,0.4)] text-white' : 'text-slate-500 hover:text-red-400'}`}
            >
              <i className="fas fa-moon"></i> NOCHE
            </button>
          </div>
        )}

        {/* DISPLAY PRINCIPAL */}
        <div className={`w-full max-w-[360px] aspect-[4/5] rounded-[32px] p-4 flex flex-col items-center justify-center relative overflow-hidden shadow-2xl transition-all bg-black ${isNightTime() ? 'border-red-700 border-[8px] shadow-[0_0_30px_rgba(185,28,28,0.3)]' : 'border-red-600 border-[4px] shadow-[0_0_20px_rgba(220,38,38,0.2)]'}`}>
          <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle, #ff0000 1px, transparent 1px)', backgroundSize: '15px 15px' }}></div>
          
          <div className="z-10 text-center w-full flex flex-col items-center h-full justify-around">
            <div className="text-lg font-black text-white uppercase tracking-widest opacity-90">
              TOTAL A PAGAR:
            </div>
            
            <div className="font-mono-digital flex items-center justify-center tracking-tighter text-red-600 drop-shadow-[0_0_15px_rgba(220,38,38,0.7)]">
              <span className="text-3xl font-bold mr-1 opacity-80">$</span>
              <span className="text-6xl sm:text-7xl leading-none font-bold">
                {trip.totalFare.toFixed(2)}
              </span>
            </div>

            {isNightTime() && (
              <div className="my-1">
                <span className="bg-red-600 text-[9px] font-black text-white px-2 py-0.5 rounded-full animate-pulse border border-white/20 uppercase">
                  TARIFA NOCTURNA +{settings.nightExtraPercentage}%
                </span>
              </div>
            )}
            
            <div className="w-full space-y-4 border-t border-white/20 pt-4">
              <div className="flex flex-col items-center">
                <span className="text-xs sm:text-sm font-black text-white/70 uppercase tracking-widest mb-1">METROS RECORRIDOS</span>
                <div className="font-mono-digital text-6xl text-white font-bold leading-none">
                  {(trip.distance * 1000).toFixed(0)}
                </div>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-xs sm:text-sm font-black text-white/70 uppercase tracking-widest mb-1">TIEMPO TRANSCURRIDO</span>
                <div className="font-mono-digital text-5xl text-white font-bold leading-none opacity-90">
                  {formatTime(trip.elapsedTime)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* CHECKBOX PANTALLA */}
        {!trip.isActive && (
          <label className={`flex items-center gap-3 mt-2 px-4 py-3 rounded-xl border cursor-pointer transition-colors ${!nightModeActive ? 'bg-zinc-800 border-zinc-600 text-zinc-200' : 'bg-slate-800 border-slate-700 text-slate-300'}`}>
            <input 
              type="checkbox" 
              checked={settings.keepScreenOn}
              onChange={(e: any) => saveSettings({...settings, keepScreenOn: e.target.checked})}
              className="w-6 h-6 accent-sky-500 rounded cursor-pointer"
            />
            <span className="text-sm font-bold">Mantener la pantalla encendida</span>
          </label>
        )}

        {/* PANEL DE DIAGNÓSTICO (Solo durante viaje activo) */}
        {trip.isActive && (
          <div className="bg-black/80 backdrop-blur-md rounded-xl p-2 w-full max-w-[280px] border border-red-900/50 flex flex-col items-center">
            <div className="flex justify-between w-full px-2">
              <span className="text-[8px] font-bold text-slate-500">PUNTOS GPS: {gpsPointsCount}</span>
              <span className="text-[8px] font-bold text-slate-500">PRECISIÓN: {gpsAccuracy?.toFixed(1)}m</span>
            </div>
            <div className="text-[7px] font-mono text-slate-600 mt-1 truncate w-full text-center">
              {gpsCoords ? `${gpsCoords.lat.toFixed(6)}, ${gpsCoords.lng.toFixed(6)}` : 'Sincronizando satélites...'}
            </div>
          </div>
        )}
      </main>

      {/* FOOTER CONTROLS */}
      <footer className={`p-4 border-t shrink-0 shadow-2xl ${!nightModeActive ? 'bg-zinc-800 border-red-900/50' : 'bg-black border-red-900/50'}`}>
        <div className="max-w-md mx-auto flex gap-3">
          <button 
            onClick={resetTrip}
            className={`w-16 h-16 rounded-2xl flex items-center justify-center transition-all border-2 ${!nightModeActive ? 'bg-zinc-700 border-red-900/50 text-red-400 hover:bg-zinc-600' : 'bg-zinc-900 border-red-900/50 text-red-500 hover:bg-red-950'}`}
            aria-label="Reiniciar"
          >
            <i className="fas fa-trash-alt text-xl"></i>
          </button>
          
          {!trip.isActive ? (
            <button 
              onClick={startTrip}
              className={`flex-1 h-16 text-white rounded-2xl flex items-center justify-center gap-3 font-black text-lg shadow-lg transition-all active:scale-95 ${!nightModeActive ? 'bg-red-600 hover:bg-red-500 border-2 border-red-500' : 'bg-red-600 hover:bg-red-500 border-2 border-red-400 shadow-[0_0_20px_rgba(220,38,38,0.4)]'}`}
            >
              <i className="fas fa-play text-sm"></i> INICIAR VIAJE
            </button>
          ) : (
            <button 
              onClick={stopTrip}
              className={`flex-1 h-16 rounded-2xl flex items-center justify-center gap-3 font-black text-lg transition-all active:scale-95 animate-pulse border-2 ${!nightModeActive ? 'bg-zinc-800 border-red-500 text-red-500 hover:bg-zinc-700 shadow-lg' : 'bg-black border-red-600 text-red-500 hover:bg-red-950 shadow-[0_0_20px_rgba(220,38,38,0.2)]'}`}
            >
              <i className="fas fa-stop text-sm"></i> FINALIZAR
            </button>
          )}
        </div>
      </footer>

      {showSettings && (
        <SettingsModal 
          settings={settings} 
          onSave={saveSettings} 
          onClose={() => setShowSettings(false)} 
        />
      )}

      {showHistory && (
        <HistoryModal 
          history={tripHistory} 
          onClose={() => setShowHistory(false)} 
          onClear={() => {
            setTripHistory([]);
            localStorage.removeItem('taximetro_history');
          }}
        />
      )}
    </div>
  );
};

export default App;
