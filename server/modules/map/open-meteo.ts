import type { WeatherView } from './weather.ts';

const labels: Record<number, string> = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Fog', 51: 'Drizzle', 53: 'Drizzle', 55: 'Drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorms', 96: 'Storms with hail', 99: 'Storms with hail' };
let held: WeatherView | undefined;
let tried = 0;
let inFlight = false;
const label = (code: unknown) => typeof code === 'number' ? labels[code] ?? 'Unknown' : 'Unknown';
const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? n : null;

/** An optional, cached fallback when Home Assistant weather is not configured. */
export function openMeteoWeather(at: Date): WeatherView | undefined {
  const lat = Number(process.env.BURROW_WEATHER_LAT), lon = Number(process.env.BURROW_WEATHER_LON);
  if (!process.env.BURROW_WEATHER_LAT?.trim() || !process.env.BURROW_WEATHER_LON?.trim() || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
  const now = at.getTime();
  if (!inFlight && now - tried >= 5 * 60_000) {
    tried = now; inFlight = true;
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({ latitude: String(lat), longitude: String(lon), current: 'temperature_2m,weather_code', daily: 'weather_code,temperature_2m_max,temperature_2m_min', temperature_unit: 'fahrenheit', timezone: 'auto', forecast_days: '7' }).toString();
    void fetch(url, { signal: AbortSignal.timeout(10_000) }).then(async response => {
      if (!response.ok) throw new Error('Weather request failed');
      const data = await response.json() as { current?: { temperature_2m?: unknown; weather_code?: unknown }; daily?: { time?: unknown; weather_code?: unknown; temperature_2m_max?: unknown; temperature_2m_min?: unknown } };
      if (!data.current || finite(data.current.temperature_2m) === null) throw new Error('Weather response missing current temperature');
      const daily = data.daily, times = Array.isArray(daily?.time) ? daily.time : [];
      const codes = Array.isArray(daily?.weather_code) ? daily.weather_code : [], highs = Array.isArray(daily?.temperature_2m_max) ? daily.temperature_2m_max : [], lows = Array.isArray(daily?.temperature_2m_min) ? daily.temperature_2m_min : [];
      const observed = new Date().toISOString();
      held = { now: { condition: label(data.current.weather_code), temperature: finite(data.current.temperature_2m), unit: 'F', observed_at: observed, stale: false }, forecast: times.slice(0, 7).flatMap((day, i) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? [{ day, condition: label(codes[i]), high: finite(highs[i]), low: finite(lows[i]) }] : []), forecast_at: observed };
    }).catch(() => {}).finally(() => { inFlight = false; });
  }
  if (!held?.now?.observed_at) return held;
  const stale = now - Date.parse(held.now.observed_at) > 2 * 60 * 60_000;
  return { ...held, now: { ...held.now, stale }, forecast: stale ? [] : held.forecast };
}
