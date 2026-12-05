import { expect, test } from 'bun:test';
import { openMeteoWeather } from '../server/modules/map/open-meteo.ts';
import { currentWeather, forecastFor } from '../client/src/wall/weather/sky.ts';
import { houseDay } from '../client/src/wall/home/header.ts';

test('Open-Meteo weather is opt-in and returns cached current conditions', async () => {
  const lat = process.env.BURROW_WEATHER_LAT, lon = process.env.BURROW_WEATHER_LON, original = globalThis.fetch;
  try {
    delete process.env.BURROW_WEATHER_LAT; delete process.env.BURROW_WEATHER_LON;
    expect(openMeteoWeather(new Date())).toBeUndefined();
    process.env.BURROW_WEATHER_LAT = '35.1983'; process.env.BURROW_WEATHER_LON = '-111.6513';
    let calls = 0;
    globalThis.fetch = (async () => { calls++; return Response.json({ current: { temperature_2m: 47, weather_code: 2 }, daily: { time: ['2026-12-04'], weather_code: [2], temperature_2m_max: [52], temperature_2m_min: [28] } }); }) as unknown as typeof fetch;
    expect(openMeteoWeather(new Date())).toBeUndefined();
    await new Promise(resolve => setTimeout(resolve, 0));
    const weather = openMeteoWeather(new Date());
    expect(weather?.now).toMatchObject({ temperature: 47, condition: 'Partly cloudy', stale: false });
    expect(weather?.forecast[0]).toMatchObject({ high: 52, low: 28 });
    expect(calls).toBe(1);
  } finally {
    globalThis.fetch = original;
    if (lat === undefined) delete process.env.BURROW_WEATHER_LAT; else process.env.BURROW_WEATHER_LAT = lat;
    if (lon === undefined) delete process.env.BURROW_WEATHER_LON; else process.env.BURROW_WEATHER_LON = lon;
  }
});

test('Open-Meteo conditions render on the newspaper and forecast', () => {
  const now = new Date();
  for (const condition of ['Clear', 'Mostly clear', 'Partly cloudy', 'Cloudy', 'Fog', 'Drizzle', 'Freezing drizzle', 'Rain', 'Heavy rain', 'Freezing rain', 'Snow', 'Heavy snow', 'Showers', 'Heavy showers', 'Snow showers', 'Thunderstorms', 'Storms with hail']) {
    const weather = { now: { condition, temperature: 40, unit: 'F', observed_at: now.toISOString(), stale: false }, forecast_at: now.toISOString(), forecast: [{ day: houseDay(now), condition, high: 45, low: 25 }] };
    expect(currentWeather(weather, now), condition).not.toBeNull();
    expect(forecastFor(weather, houseDay(now), now)?.mark, condition).not.toBeNull();
  }
});
