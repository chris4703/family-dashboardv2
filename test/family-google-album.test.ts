import { describe, expect, test } from 'bun:test';
import { parseAlbumPage } from '../server/modules/pensieve/google-album.ts';
import { photoCard } from '../client/src/wall/home/photo.ts';
import type { PensievePanelBlock } from '../client/src/api.ts';
import { photoId } from '../client/src/wall/memories/model.ts';

function response(items: unknown[], next: string | null = null): string {
  return `)]}'\n${JSON.stringify([['wrb.fr', 'snAcKc', JSON.stringify([null, items, next])]])}\n`;
}
describe('Google shared family album', () => {
  test('parses photos and videos and rejects unexpected image hosts', () => {
    const item = ['photo-one', ['https://lh3.googleusercontent.com/image', 800, 600], 1609459200000];
    const video = ['video-one', ['https://lh3.googleusercontent.com/video', 800, 600], 1609459200000, { '76647426': 42 }];
    const unsafe = ['bad-one', ['https://example.com/image', 800, 600], 1609459200000];
    const result = parseAlbumPage(response([item, video, unsafe], 'next-page'));
    expect(result.items).toHaveLength(2);
    expect(result.items[0]!.video).toBe(false);
    expect(result.items[1]!.video).toBe(true);
    expect(result.items[0]!.year).toBe(2021);
    expect(result.next).toBe('next-page');
  });
  test('labels an album picture without claiming it was taken today', () => {
    const block = { source: 'google_album', status: 'ok', slides: [{ year: 2020, ago: 'family album', people: [], place: null, src: '/api/panel/m/pensieve/google/abc' }] } as unknown as PensievePanelBlock;
    expect(photoCard(block, 0)).toMatchObject({ caption: 'Family photos', ago: 'from our album' });
  });
  test('the photo viewer accepts only the album proxy route', () => {
    const id = 'a'.repeat(32);
    expect(photoId(`/api/panel/m/pensieve/google/${id}`)).toBe(id);
    expect(photoId(`https://example.com/${id}`)).toBeNull();
  });
});
