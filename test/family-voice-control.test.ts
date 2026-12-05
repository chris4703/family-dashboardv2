import { afterEach, describe, expect, test } from 'bun:test';
import { HomeAssistantClient } from '../server/ha.ts';
import { parseFamilyLightCommand } from '../server/family-voice-lights.ts';

const oldRead = process.env.BURROW_HASS_READ_ONLY;
const oldControl = process.env.BURROW_FAMILY_LIGHT_CONTROL;
afterEach(() => {
  if (oldRead === undefined) delete process.env.BURROW_HASS_READ_ONLY; else process.env.BURROW_HASS_READ_ONLY = oldRead;
  if (oldControl === undefined) delete process.env.BURROW_FAMILY_LIGHT_CONTROL; else process.env.BURROW_FAMILY_LIGHT_CONTROL = oldControl;
});

describe('family voice light control', () => {
  test('recognizes one named light and rejects multiple devices and parent-only devices', () => {
    expect(parseFamilyLightCommand('Can you turn off the stairs lights?')).toEqual({ name: 'stairs', state: 'off' });
    expect(parseFamilyLightCommand('turn the stairs light on')).toEqual({ name: 'stairs', state: 'on' });
    for (const text of ['turn off all the lights', 'turn off the garage door', 'turn off the stairs lights and turn off the TV', 'turn on stairs lights then unlock the door']) expect(parseFamilyLightCommand(text)).toBeNull();
  });
  test('the exception sends only light commands, and generic services stay blocked', async () => {
    process.env.BURROW_HASS_READ_ONLY = '1'; process.env.BURROW_FAMILY_LIGHT_CONTROL = '1';
    const requests: string[] = [];
    const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
      requests.push(`${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`);
      return (init?.method === 'GET') ? Response.json({ entity_id: 'light.stairs', state: 'on', attributes: {} }) : Response.json([]);
    }) as typeof fetch;
    const client = new HomeAssistantClient('http://ha.example', 'fixture-token', { fetch: fetcher });
    (client as unknown as { cache: Map<string, unknown> }).cache.set('light.stairs', { entity_id: 'light.stairs', state: 'off', attributes: {} });
    client.getSync = () => ({ mode: 'poll', fresh: true, last_success: null });
    expect(await client.familyLightPower('switch.lock', 'on')).toMatchObject({ ok: false });
    await expect(client.callService('child', 'switch.lock', 'switch', 'turn_off')).rejects.toThrow('read-only');
    expect(await client.familyLightPower('light.stairs', 'on')).toMatchObject({ ok: true, state: { state: 'on' } });
    expect(requests).toEqual(['POST /api/services/light/turn_on', 'GET /api/states/light.stairs']);
  });
});
