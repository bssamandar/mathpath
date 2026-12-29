import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { ChapterFile } from '../importer';
import { checkAssetsIndex, hasMediaErrors } from './assets-index';

const limits = { maxImageBytes: 100_000, maxImageSide: 4096, maxVideoBytes: 1_000_000 };
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const bi = (a: string) => ({ 'uz-Latn': a, ru: a });

const png = (w: number, h: number) => {
  const b = Buffer.alloc(48);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};
const SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="5" height="5"/></svg>',
);
const DIRTY = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="5" height="5" onclick="x()"/></svg>',
);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(20)]);

const chapter = {
  track: { slug: 'school-maths' },
  course: { slug: 'grade-5' },
  chapter: { slug: 'demo' },
  topics: [{ slug: 'topic-one', questions: [{ externalRef: 'q-one' }] }],
} as unknown as ChapterFile;

const files: Record<string, Buffer> = {
  'figure.svg': SVG,
  'photo.png': png(64, 64),
  'dirty.svg': DIRTY,
  'big.png': png(5000, 10),
  'clip.mp4': MP4,
};
const read = (n: string) => files[n] ?? null;

function asset(fileName: string, contentType: string, extra: Record<string, unknown> = {}) {
  const f = files[fileName];
  return {
    assetRef: fileName.replace(/\./g, '-'),
    fileName,
    contentType,
    sizeBytes: f?.length ?? 10,
    sha256: f ? sha(f) : 'a'.repeat(64),
    alt: bi('Rasm'),
    links: [{ type: 'topic', topicSlug: 'topic-one' }],
    ...extra,
  };
}
const index = (...assets: unknown[]) => ({
  assetsIndexVersion: 1,
  trackSlug: 'school-maths',
  courseSlug: 'grade-5',
  chapterSlug: 'demo',
  assets,
});
const codes = (raw: unknown, ch: ChapterFile | null = chapter) =>
  checkAssetsIndex(raw, read, limits, ch).issues.map((i) => i.code);

describe('assets-index', () => {
  it('accepts svg, png and mp4 and returns the bytes to store', () => {
    const r = checkAssetsIndex(
      index(
        asset('figure.svg', 'image/svg+xml'),
        asset('photo.png', 'image/png', { links: [{ type: 'question', questionRef: 'q-one' }] }),
        asset('clip.mp4', 'video/mp4'),
      ),
      read,
      limits,
      chapter,
    );
    expect(r.issues).toEqual([]);
    expect(r.assets.map((a) => a.assetRef)).toEqual(['figure-svg', 'photo-png', 'clip-mp4']);
  });

  it('flags a wrong hash and size', () => {
    expect(
      codes(index(asset('photo.png', 'image/png', { sha256: 'b'.repeat(64), sizeBytes: 3 }))),
    ).toEqual(['SIZE_MISMATCH', 'HASH_MISMATCH']);
  });

  it('flags a missing file and a type that does not match the extension', () => {
    expect(codes(index(asset('nope.png', 'image/png')))).toContain('FILE_MISSING');
    expect(codes(index(asset('photo.png', 'image/webp')))).toContain('TYPE_MISMATCH');
  });

  it('cleans a dirty svg with a warning and keeps the cleaned bytes', () => {
    const r = checkAssetsIndex(index(asset('dirty.svg', 'image/svg+xml')), read, limits, chapter);
    expect(hasMediaErrors(r.issues)).toBe(false);
    expect(r.issues.map((i) => i.code)).toEqual(['SVG_CLEANED']);
    const text = r.assets[0]!.bytes.toString();
    expect(text).not.toMatch(/script|onclick/);
    expect(r.assets[0]!.sha256).toBe(sha(r.assets[0]!.bytes));
  });

  it('flags an oversized image and a fake png', () => {
    expect(codes(index(asset('big.png', 'image/png')))).toContain('IMAGE_TOO_LARGE');
    files['fake.png'] = Buffer.from('not a png at all, just text padding.....');
    expect(codes(index(asset('fake.png', 'image/png')))).toContain('NOT_PNG');
  });

  it('checks links against the chapter', () => {
    expect(
      codes(
        index(
          asset('figure.svg', 'image/svg+xml', {
            links: [
              { type: 'topic', topicSlug: 'other-topic' },
              { type: 'question', questionRef: 'q-none' },
              { type: 'video_scene', videoAssetRef: 'no-video', sceneStartSecond: 3 },
            ],
          }),
        ),
      ),
    ).toEqual(['LINK_TOPIC_UNKNOWN', 'LINK_QUESTION_UNKNOWN', 'LINK_VIDEO_UNKNOWN']);
    expect(
      codes(
        index(
          asset('clip.mp4', 'video/mp4', { links: [{ type: 'question', questionRef: 'q-one' }] }),
        ),
      ),
    ).toContain('LINK_NOT_ALLOWED');
  });

  it('links a scene to a video of the same index', () => {
    const r = checkAssetsIndex(
      index(
        asset('clip.mp4', 'video/mp4'),
        asset('figure.svg', 'image/svg+xml', {
          links: [{ type: 'video_scene', videoAssetRef: 'clip-mp4', sceneStartSecond: 12 }],
        }),
      ),
      read,
      limits,
      chapter,
    );
    expect(r.issues).toEqual([]);
  });

  it('rejects duplicates, folders in names, unknown fields and another chapter', () => {
    expect(
      codes(index(asset('figure.svg', 'image/svg+xml'), asset('figure.svg', 'image/svg+xml'))),
    ).toEqual(['DUPLICATE_REF', 'DUPLICATE_FILE']);
    expect(codes(index(asset('../x.svg', 'image/svg+xml')))).toContain('SCHEMA');
    expect(codes(index(asset('figure.svg', 'image/svg+xml', { extra: 1 })))).toContain(
      'UNKNOWN_FIELD',
    );
    const other = { ...index(asset('figure.svg', 'image/svg+xml')), chapterSlug: 'else' };
    expect(codes(other)).toContain('CHAPTER_MISMATCH');
  });

  it('warns when no chapter file is given', () => {
    expect(codes(index(asset('figure.svg', 'image/svg+xml')), null)).toEqual([
      'REFERENCES_NOT_CHECKED',
    ]);
  });

  it('requires alt text in both languages', () => {
    expect(
      codes(index(asset('figure.svg', 'image/svg+xml', { alt: { 'uz-Latn': 'Rasm' } }))),
    ).toContain('SCHEMA');
  });
});
