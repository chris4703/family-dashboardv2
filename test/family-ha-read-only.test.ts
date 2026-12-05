import { afterEach, describe, expect, test } from 'bun:test';
import { HomeAssistantClient } from '../server/ha.ts';

const original = process.env.BURROW_HASS_READ_ONLY;
afterEach(() => { if (original === undefined) delete process.env.BURROW_HASS_READ_ONLY; else process.env.BURROW_HASS_READ_ONLY = original; });

describe('family Home Assistant read-only connection', () => {
  test('does not send device or script commands to Home Assistant', async () => {
    process.env.BURROW_HASS_READ_ONLY = '1';
    const requests: string[] = [];
    const client = new HomeAssistantClient('http://ha.example', 'test-token', { fetch: (async (input: string | URL | Request) => { requests.push(String(input)); return Response.json({}); }) as typeof fetch });
    await expect(client.callService('family', 'light.kitchen', 'light', 'turn_off')).rejects.toThrow('read-only');
    await expect(client.runScript('script.test', { cue: 'go' })).rejects.toThrow('read-only');
    expect(requests).toEqual([]);
  });
  test('still allows the read-only weather forecast service', async () => {
    process.env.BURROW_HASS_READ_ONLY = '1';
    const requests: string[] = [];
    const client = new HomeAssistantClient('http://ha.example', 'test-token', { fetch: (async (input: string | URL | Request) => { requests.push(String(input)); return Response.json({ service_response: { 'weather.home': { forecast: [] } } }); }) as typeof fetch });
    expect(await client.weatherForecasts('weather.home')).toEqual([]);
    expect(requests).toHaveLength(1);
  });
});
