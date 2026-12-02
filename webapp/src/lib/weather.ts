import { useEffect, useState } from 'react';

// Real weather for the Dashboard hero, from Open-Meteo (free, no API key).
// Opt-in: nothing is requested until the user turns it on in Management. Only a
// coarse position (rounded to 0.1° ≈ 11 km) is sent. The last reading is cached
// so the hero still shows something offline.

const KEY = 'weather-settings';
const CACHE_KEY = 'weather-cache';
const MAX_AGE_MS = 30 * 60 * 1000;

export interface WeatherSettings {
  enabled: boolean;
  /** Rounded coordinates; absent until a position has been chosen. */
  lat?: number;
  lon?: number;
  /** 'device' = this phone's position, 'bangkok' = fixed fallback. */
  source?: 'device' | 'bangkok';
}

export type WeatherKind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'storm' | 'snow';

export interface Weather {
  kind: WeatherKind;
  temp: number;
  isDay: boolean;
  fetchedAt: number;
}

export const BANGKOK = { lat: 13.8, lon: 100.5 };

export function getWeatherSettings(): WeatherSettings {
  try {
    return { enabled: false, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<WeatherSettings>) };
  } catch {
    return { enabled: false };
  }
}

export function setWeatherSettings(settings: WeatherSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
    localStorage.removeItem(CACHE_KEY);
    window.dispatchEvent(new Event('weather-settings'));
  } catch {
    // storage blocked — weather just stays off
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Asks the browser for this device's position (the permission prompt appears here). */
export function locateDevice(): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('เครื่องนี้ไม่รองรับการระบุตำแหน่ง'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: round1(p.coords.latitude), lon: round1(p.coords.longitude) }),
      (e) => reject(new Error(e.code === e.PERMISSION_DENIED ? 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง' : 'หาตำแหน่งไม่เจอ')),
      { timeout: 10000, maximumAge: 60 * 60 * 1000 },
    );
  });
}

// WMO weather interpretation codes → our scenes.
export function kindFromCode(code: number): WeatherKind {
  if (code === 0) return 'clear';
  if (code <= 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloudy';
}

export const WEATHER_LABEL: Record<WeatherKind, string> = {
  clear: 'ท้องฟ้าโปร่ง',
  partly: 'มีเมฆบางส่วน',
  cloudy: 'เมฆมาก',
  fog: 'หมอก',
  drizzle: 'ฝนปรอยๆ',
  rain: 'ฝนตก',
  storm: 'พายุฝนฟ้าคะนอง',
  snow: 'หิมะ',
};

function readCache(): Weather | null {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Weather | null;
  } catch {
    return null;
  }
}

async function fetchWeather(lat: number, lon: number): Promise<Weather> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`weather ${res.status}`);
  const { current } = (await res.json()) as { current: { temperature_2m: number; weather_code: number; is_day: number } };
  return { kind: kindFromCode(current.weather_code), temp: Math.round(current.temperature_2m), isDay: current.is_day === 1, fetchedAt: Date.now() };
}

/** Current weather for the hero, or null while off / loading / unavailable. */
export function useWeather(): Weather | null {
  const [settings, setSettings] = useState(getWeatherSettings);
  const [weather, setWeather] = useState<Weather | null>(() => readCache());

  useEffect(() => {
    const onChange = () => {
      setSettings(getWeatherSettings());
      setWeather(readCache());
    };
    window.addEventListener('weather-settings', onChange);
    return () => window.removeEventListener('weather-settings', onChange);
  }, []);

  const { enabled, lat, lon } = settings;
  useEffect(() => {
    if (!enabled || lat === undefined || lon === undefined) {
      setWeather(null);
      return;
    }
    let cancelled = false;
    const refresh = async () => {
      const cached = readCache();
      if (cached && Date.now() - cached.fetchedAt < MAX_AGE_MS) return;
      try {
        const fresh = await fetchWeather(lat, lon);
        if (cancelled) return;
        localStorage.setItem(CACHE_KEY, JSON.stringify(fresh));
        setWeather(fresh);
      } catch {
        // offline or API down — keep whatever is cached
      }
    };
    void refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, lat, lon]);

  return enabled ? weather : null;
}
