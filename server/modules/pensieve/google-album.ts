/** Read-only shared Google Photos album. The public web RPC is undocumented and may change.
 * The extraction approach follows album_slideshow's MIT-licensed google_scraper.py:
 * https://github.com/eyalgal/album_slideshow */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cacheDir } from './cache.ts';
import { inNets } from '../../lib/nets.ts';
import { notFound } from '../../lib/http.ts';

type AlbumItem = { id: string; url: string; year: number; video: boolean };
let items: AlbumItem[] = [];
let refreshed: string | null = null;
let started = false;
let preparing = false;
const failedVideo = new Map<string, number>();
const videoDir = () => join(cacheDir(), 'google-video');
const videoPath = (id: string) => join(videoDir(), `${id}.mp4`);
const VIDEO_CACHE_LIMIT = 1024 * 1024 * 1024;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36';
const MAX_BYTES = 15 * 1024 * 1024;
const SHARE_KEYS = /snAcKc[^}]*?request:\s*\[\s*"([A-Za-z0-9_-]+)"\s*,\s*null\s*,\s*null\s*,\s*"([A-Za-z0-9_-]+)"/s;

export const googleAlbumConfigured = () => Boolean(process.env.BURROW_GOOGLE_PHOTOS_ALBUM?.trim());
function isVideo(value: unknown, depth = 0): boolean {
  if (depth > 6 || !value || typeof value !== 'object') return false;
  if (!Array.isArray(value) && Object.hasOwn(value, '76647426')) return true;
  return Object.values(value).some((child) => isVideo(child, depth + 1));
}
export function parseAlbumPage(body: string): { items: AlbumItem[]; next: string | null } {
  const text = body.trimStart().replace(/^\)\]\}'/, '').trimStart();
  const entries = JSON.parse(text.split('\n')[0]!) as unknown[];
  const wrapper = entries.find((entry): entry is unknown[] => Array.isArray(entry) && entry[0] === 'wrb.fr' && typeof entry[2] === 'string');
  if (!wrapper) throw new Error('album response has no photo data');
  const inner = JSON.parse(wrapper[2] as string) as unknown[];
  if (!Array.isArray(inner[1])) throw new Error('album response has no item list');
  const parsed: AlbumItem[] = [];
  for (const raw of inner[1]) {
    if (!Array.isArray(raw) || typeof raw[0] !== 'string' || !Array.isArray(raw[1]) || typeof raw[1][0] !== 'string') continue;
    let url: URL;
    try { url = new URL(raw[1][0]); } catch { continue; }
    if (url.protocol !== 'https:' || url.hostname !== 'lh3.googleusercontent.com' || url.username || url.password || url.port) continue;
    const id = createHash('sha256').update(raw[0]).digest('hex').slice(0, 32);
    const captured = typeof raw[2] === 'number' ? new Date(raw[2]) : null;
    const year = captured && Number.isFinite(captured.getTime()) ? captured.getUTCFullYear() : 0;
    parsed.push({ id, url: url.href.replace(/=[wh]\d+(?:-[a-z0-9]+)*$/i, '') + '=w1920-h1080', year, video: isVideo(raw) });
  }
  return { items: parsed, next: typeof inner[2] === 'string' && inner[2] ? inner[2] : null };
}

export async function refreshGoogleAlbum(): Promise<void> {
  const share = process.env.BURROW_GOOGLE_PHOTOS_ALBUM?.trim();
  if (!share) return;
  const link = new URL(share);
  if (link.protocol !== 'https:' || !['photos.app.goo.gl', 'photos.google.com'].includes(link.hostname) || link.username || link.password || link.port) throw new Error('invalid album address');
  const response = await fetch(link, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok || new URL(response.url).hostname !== 'photos.google.com') throw new Error('album unavailable');
  const html = await response.text();
  if (html.length > 12_000_000) throw new Error('album page too large');
  const keys = SHARE_KEYS.exec(html);
  if (!keys) throw new Error('album is not available as a shared album');
  const [, albumKey, authKey] = keys;
  const collected = new Map<string, AlbumItem>();
  let next: string | null = null;
  for (let page = 0; page < 20; page++) {
    const inner = JSON.stringify([albumKey, next, null, authKey]);
    const form = new URLSearchParams({ 'f.req': JSON.stringify([[['snAcKc', inner, null, 'generic']]]) });
    const url = `https://photos.google.com/u/0/_/PhotosUi/data/batchexecute?rpcids=snAcKc&source-path=/share/${albumKey}`;
    const res = await fetch(url, { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8', origin: 'https://photos.google.com', referer: `https://photos.google.com/share/${albumKey}?key=${authKey}` }, body: form, signal: AbortSignal.timeout(25_000), redirect: 'error' });
    if (!res.ok) throw new Error('album photo list unavailable');
    const result = parseAlbumPage(await res.text());
    for (const item of result.items) collected.set(item.id, item);
    if (!result.next || result.next === next) break;
    next = result.next;
  }
  items = [...collected.values()];
  refreshed = new Date().toISOString();
  void prepareVideos().catch(() => console.warn('Family album video preparation failed.'));
}

/** Prepare small, silent H.264 previews in the private local cache, one at a time. */
async function prepareVideos(): Promise<void> {
  if (preparing) return;
  preparing = true;
  try {
    mkdirSync(videoDir(), { recursive: true, mode: 0o700 });
    const currentIds = new Set(items.filter(entry => entry.video).map(entry => entry.id));
    let cacheBytes = 0;
    for (const name of readdirSync(videoDir())) {
      const match = /^([a-f0-9]{32})\.mp4$/.exec(name);
      if (!match) continue;
      const path = join(videoDir(), name);
      if (!currentIds.has(match[1]!)) rmSync(path, { force: true });
      else cacheBytes += statSync(path).size;
    }
    for (const item of items.filter(entry => entry.video)) {
      if (existsSync(videoPath(item.id)) || Date.now() - (failedVideo.get(item.id) ?? 0) < 10 * 60_000) continue;
      const input = join(videoDir(), `.${item.id}.input`), output = join(videoDir(), `.${item.id}.tmp.mp4`);
      try {
        const original = await fetchGoogleVideo(item);
        await Bun.write(input, original);
        const child = Bun.spawn(['ffmpeg', '-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-i', input, '-t', '45', '-map', '0:v:0', '-an', '-sn', '-dn', '-map_metadata', '-1', '-vf', 'scale=\'min(1080,iw)\':\'min(1080,ih)\':force_original_aspect_ratio=decrease:force_divisible_by=2', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output], { stdout: 'ignore', stderr: 'ignore' });
        const timer = setTimeout(() => child.kill(), 180_000);
        let code: number;
        try { code = await child.exited; } finally { clearTimeout(timer); }
        if (code !== 0 || !existsSync(output) || statSync(output).size === 0) throw new Error('video conversion failed');
        const size = statSync(output).size;
        if (cacheBytes + size > VIDEO_CACHE_LIMIT) throw new Error('video cache full');
        renameSync(output, videoPath(item.id));
        cacheBytes += size;
        failedVideo.delete(item.id);
        console.info('Family album video prepared.');
      } catch { failedVideo.set(item.id, Date.now()); console.warn('Family album video could not be prepared; will retry later.'); }
      finally { rmSync(input, { force: true }); rmSync(output, { force: true }); }
    }
  } finally { preparing = false; }
}

export function startGoogleAlbum(): void {
  if (!googleAlbumConfigured() || started) return;
  started = true;
  const run = () => { void refreshGoogleAlbum().catch(() => console.warn('Family photo album refresh failed; keeping the last successful list.')); };
  run();
  setInterval(run, 15 * 60_000).unref();
}

export function googleAlbumPanel() {
  return { source: 'google_album' as const, status: refreshed ? 'ok' as const : 'offline' as const, asOf: refreshed, slides: items.slice(0, 300).map((item) => ({ year: item.year, ago: 'family album', people: [] as string[], place: null, src: `/api/panel/m/pensieve/google/${item.id}`, ...(item.video && existsSync(videoPath(item.id)) ? { motion: `/api/panel/m/pensieve/google-video/${item.id}` } : {}) })) };
}

/** Serve a prepared video belonging to the current album to the family network. */
export async function googleAlbumVideo(id: string, ip: string): Promise<Response> {
  if (!inNets(ip, process.env.BURROW_WALL_NETS)) throw notFound('no such video');
  const item = items.find((photo) => photo.id === id && photo.video);
  if (!item || !existsSync(videoPath(id))) throw notFound('no such video');
  return new Response(Bun.file(videoPath(id)), { headers: { 'content-type': 'video/mp4', 'cache-control': 'private, max-age=1800', 'x-content-type-options': 'nosniff' } });
}

async function fetchGoogleVideo(item: AlbumItem): Promise<Response> {
  const url = item.url.replace(/=w1920-h1080$/, '=dv');
  let response: Response;
  try {
    const first = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    if (first.status >= 300 && first.status < 400) {
      const destination = new URL(first.headers.get('location') ?? '', url);
      if (destination.protocol !== 'https:' || destination.hostname !== 'video-downloads.googleusercontent.com' || destination.username || destination.password || destination.port) throw new Error('unexpected video host');
      response = await fetch(destination, { redirect: 'error', signal: AbortSignal.timeout(120_000) });
    } else response = first;
  } catch { throw notFound('no such video'); }
  const length = Number(response.headers.get('content-length'));
  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok || !response.body || !/^video\/(mp4|quicktime)(?:;|$)/i.test(contentType) || !length || length > 64 * 1024 * 1024) throw notFound('no such video');
  return response;
}

export async function googleAlbumImage(id: string, ip: string): Promise<Response> {
  if (!inNets(ip, process.env.BURROW_WALL_NETS)) throw notFound('no such photo');
  const item = items.find((photo) => photo.id === id);
  if (!item) throw notFound('no such photo');
  const response = await fetch(item.url, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
  if (!response.ok || !response.body || !/^image\/(jpeg|png|webp|avif)$/i.test(response.headers.get('content-type') ?? '')) throw notFound('no such photo');
  if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) throw notFound('no such photo');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > MAX_BYTES) { await reader.cancel(); throw notFound('no such photo'); }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new Response(bytes, { headers: { 'content-type': response.headers.get('content-type')!, 'cache-control': 'private, max-age=1800', 'x-content-type-options': 'nosniff' } });
}
