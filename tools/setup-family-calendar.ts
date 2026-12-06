/** Browser-based read-only Google authorization. Never prints credentials. */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CALENDAR_LIST_URL, DEFAULT_PORT, readCalendarList, runMint, waitForCode } from './calendar-auth.ts';

const [credentialPath, outputPath] = process.argv.slice(2);
if (!credentialPath || !outputPath) throw new Error('usage: bun tools/setup-family-calendar.ts CLIENT_JSON PRIVATE_ENV_FILE');
const raw = JSON.parse(readFileSync(resolve(credentialPath), 'utf8')) as { installed?: { client_id?: unknown; client_secret?: unknown } };
const clientId = raw.installed?.client_id, clientSecret = raw.installed?.client_secret;
if (typeof clientId !== 'string' || typeof clientSecret !== 'string' || !clientId || !clientSecret) throw new Error('Choose the JSON downloaded for a Google Desktop OAuth client');
let refreshToken: string | undefined;
let familyIds: string[] = [];
await runMint({ clientId, clientSecret, port: DEFAULT_PORT, allowPipe: false }, {
  fetch: async (url, init) => {
    const response = await fetch(url, init);
    if (url === CALENDAR_LIST_URL && response.ok) familyIds = readCalendarList(await response.clone().json()).filter(item => item.summary === 'FamilyDashboard').map(item => item.id);
    return response;
  },
  waitForCode,
  print: (line) => {
    const text = line.trim();
    if (text.startsWith('https://accounts.google.com/')) {
      const opener = Bun.spawn(['open', text], { stdout: 'ignore', stderr: 'ignore' });
      void opener.exited;
      console.log('A Google authorization page should open in your browser.');
    } else if (text.startsWith('refresh token  ')) refreshToken = text.slice('refresh token  '.length).trim();
  },
});
if (!refreshToken) throw new Error('Google did not return a refresh token');
if (familyIds.length !== 1) throw new Error('Expected exactly one calendar named FamilyDashboard; select the correct calendar before retrying');
const entries: Record<string, string> = { BURROW_CAL_CLIENT_ID: clientId, BURROW_CAL_CLIENT_SECRET: clientSecret, BURROW_CAL_FAMILY_REFRESH_TOKEN: refreshToken, BURROW_CAL_FAMILY_CALENDAR_ID: familyIds[0]! };
for (const value of Object.values(entries)) if (!/^[A-Za-z0-9@._/+-]+$/.test(value)) throw new Error('Google returned a credential with an unsupported character; nothing was written');
const target = resolve(outputPath);
writeFileSync(target, Object.entries(entries).map(([key, value]) => `${key}=${value}`).join('\n') + '\n', { mode: 0o600, flag: 'wx' });
console.log('Family calendar read-only credentials saved to the private environment file.');
