/**
 * `assets-index.json`: the contract for pictures and videos that come with a
 * chapter. The index lists every file with its type, size and SHA-256 and says
 * what each one illustrates. The check opens each file, so a wrong hash, a
 * renamed type, an oversized picture or an unsafe SVG is found before import.
 *
 *   {
 *     "assetsIndexVersion": 1,
 *     "trackSlug": "school-maths", "courseSlug": "grade-5", "chapterSlug": "triangle-area",
 *     "assets": [{
 *       "assetRef": "triangle-height-figure",
 *       "fileName": "triangle-height-figure.svg",
 *       "contentType": "image/svg+xml",
 *       "sizeBytes": 812, "sha256": "<64 hex digits>",
 *       "alt": { "uz-Latn": "...", "ru": "..." },
 *       "links": [ { "type": "topic", "topicSlug": "find-triangle-area" } ]
 *     }]
 *   }
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { imageSize, isWebp } from '../../media/image';
import { sanitizeSvg } from '../../media/svg';
import type { ChapterFile } from '../importer';

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .min(3)
  .max(80);
const text = z.string().min(3).max(300);
const bilingual = z.strictObject({ 'uz-Latn': text, ru: text });

export const CONTENT_TYPES = [
  'image/svg+xml',
  'image/png',
  'image/jpeg',
  'image/webp',
  'video/mp4',
] as const;
const EXTENSIONS: Record<(typeof CONTENT_TYPES)[number], readonly string[]> = {
  'image/svg+xml': ['.svg'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
  'video/mp4': ['.mp4'],
};

const link = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('topic'), topicSlug: slug }),
  z.strictObject({ type: z.literal('question'), questionRef: slug }),
  z.strictObject({
    type: z.literal('video_scene'),
    videoAssetRef: slug,
    sceneStartSecond: z.number().int().min(0).max(36_000),
  }),
]);

export const assetsIndex = z.strictObject({
  assetsIndexVersion: z.literal(1),
  trackSlug: slug,
  courseSlug: slug,
  chapterSlug: slug,
  assets: z
    .array(
      z.strictObject({
        assetRef: slug,
        fileName: z
          .string()
          .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,98}$/, 'a plain file name, no folders')
          .refine((n) => !n.includes('..'), 'no ".." in a file name'),
        contentType: z.enum(CONTENT_TYPES),
        sizeBytes: z.number().int().min(1),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        alt: bilingual,
        caption: bilingual.partial().optional(),
        links: z.array(link).min(1).max(20),
      }),
    )
    .min(1)
    .max(300),
});
export type AssetsIndex = z.infer<typeof assetsIndex>;

export interface MediaIssue {
  severity: 'error' | 'warning';
  pointer: string;
  code: string;
  message: string;
  assetRef?: string;
}

export interface MediaLimits {
  maxImageBytes: number;
  maxImageSide: number;
  maxVideoBytes: number;
}

/** One verified file: what the importer stores (SVG already rebuilt). */
export interface CheckedMedia {
  assetRef: string;
  fileName: string;
  contentType: (typeof CONTENT_TYPES)[number];
  bytes: Buffer;
  sha256: string;
  alt: AssetsIndex['assets'][number]['alt'];
  caption: AssetsIndex['assets'][number]['caption'];
  links: AssetsIndex['assets'][number]['links'];
}

export interface MediaCheck {
  header: { trackSlug: string; courseSlug: string; chapterSlug: string } | null;
  assets: CheckedMedia[];
  issues: MediaIssue[];
  /** False when no chapter file was given: links to topics and questions were not verified. */
  referencesChecked: boolean;
}

export const hasMediaErrors = (issues: readonly MediaIssue[]) =>
  issues.some((i) => i.severity === 'error');

/**
 * Checks an index and its files. `read` returns a file's bytes or null.
 * Pure: reads no database and writes nothing.
 */
export function checkAssetsIndex(
  raw: unknown,
  read: (fileName: string) => Buffer | null,
  limits: MediaLimits,
  chapter: ChapterFile | null,
): MediaCheck {
  const result: MediaCheck = { header: null, assets: [], issues: [], referencesChecked: !!chapter };
  const add = (i: MediaIssue) => result.issues.push(i);
  const parsed = assetsIndex.safeParse(raw);
  if (!parsed.success) {
    for (const i of parsed.error.issues)
      add({
        severity: 'error',
        pointer: `/${i.path.join('/')}`,
        code: i.code === 'unrecognized_keys' ? 'UNKNOWN_FIELD' : 'SCHEMA',
        message: i.message,
      });
    return result;
  }
  const index = parsed.data;
  result.header = {
    trackSlug: index.trackSlug,
    courseSlug: index.courseSlug,
    chapterSlug: index.chapterSlug,
  };
  if (chapter) {
    const same =
      chapter.track.slug === index.trackSlug &&
      chapter.course.slug === index.courseSlug &&
      chapter.chapter.slug === index.chapterSlug;
    if (!same)
      add({
        severity: 'error',
        pointer: '/chapterSlug',
        code: 'CHAPTER_MISMATCH',
        message: 'the index names another track, course or chapter than the chapter file',
      });
  } else {
    add({
      severity: 'warning',
      pointer: '',
      code: 'REFERENCES_NOT_CHECKED',
      message: 'no chapter file was given: links to topics and questions were not verified',
    });
  }
  const topics = new Set(chapter?.topics.map((t) => t.slug));
  const questions = new Set(chapter?.topics.flatMap((t) => t.questions.map((q) => q.externalRef)));
  const refs = new Map<string, number>();
  const files = new Map<string, number>();
  const videos = new Set(
    index.assets.filter((a) => a.contentType === 'video/mp4').map((a) => a.assetRef),
  );

  index.assets.forEach((a, n) => {
    const at = `/assets/${n}`;
    const error = (key: string, code: string, message: string) =>
      add({ severity: 'error', pointer: `${at}${key}`, code, message, assetRef: a.assetRef });
    if (refs.has(a.assetRef))
      error('/assetRef', 'DUPLICATE_REF', `also used by assets/${refs.get(a.assetRef)}`);
    refs.set(a.assetRef, n);
    if (files.has(a.fileName))
      error('/fileName', 'DUPLICATE_FILE', `also used by assets/${files.get(a.fileName)}`);
    files.set(a.fileName, n);
    const ext = a.fileName.slice(a.fileName.lastIndexOf('.')).toLowerCase();
    if (!EXTENSIONS[a.contentType].includes(ext))
      error(
        '/fileName',
        'TYPE_MISMATCH',
        `${a.contentType} files end in ${EXTENSIONS[a.contentType].join(' or ')}`,
      );

    a.links.forEach((l, k) => {
      const lat = `/links/${k}`;
      if (a.contentType === 'video/mp4' && l.type !== 'topic')
        error(lat, 'LINK_NOT_ALLOWED', 'a video is linked to a topic');
      if (l.type === 'topic' && chapter && !topics.has(l.topicSlug))
        error(`${lat}/topicSlug`, 'LINK_TOPIC_UNKNOWN', `the chapter has no topic ${l.topicSlug}`);
      if (l.type === 'question' && chapter && !questions.has(l.questionRef))
        error(
          `${lat}/questionRef`,
          'LINK_QUESTION_UNKNOWN',
          `the chapter has no question ${l.questionRef}`,
        );
      if (l.type === 'video_scene' && !videos.has(l.videoAssetRef))
        error(
          `${lat}/videoAssetRef`,
          'LINK_VIDEO_UNKNOWN',
          `no video asset ${l.videoAssetRef} in this index`,
        );
    });

    const file = read(a.fileName);
    if (!file)
      return error('/fileName', 'FILE_MISSING', `${a.fileName} was not found next to the index`);
    const isVideo = a.contentType === 'video/mp4';
    const cap = isVideo ? limits.maxVideoBytes : limits.maxImageBytes;
    if (file.length > cap)
      return error('/sizeBytes', 'FILE_TOO_BIG', `${file.length} bytes; at most ${cap}`);
    if (file.length !== a.sizeBytes)
      error(
        '/sizeBytes',
        'SIZE_MISMATCH',
        `the file is ${file.length} bytes, the index says ${a.sizeBytes}`,
      );
    const hash = createHash('sha256').update(file).digest('hex');
    if (hash !== a.sha256) error('/sha256', 'HASH_MISMATCH', `the file's SHA-256 is ${hash}`);

    let bytes = file;
    if (a.contentType === 'image/svg+xml') {
      const s = sanitizeSvg(file, limits.maxImageBytes);
      if (!s.ok) return error('/fileName', 'SVG_REJECTED', s.reason);
      bytes = Buffer.from(s.svg);
      if (s.removed.length)
        add({
          severity: 'warning',
          pointer: `${at}/fileName`,
          code: 'SVG_CLEANED',
          message: `removed from the SVG on import: ${s.removed.slice(0, 8).join(', ')}`,
          assetRef: a.assetRef,
        });
    } else if (a.contentType === 'video/mp4') {
      if (file.toString('latin1', 4, 8) !== 'ftyp')
        return error('/fileName', 'NOT_MP4', 'not an MP4 file');
    } else {
      if (
        a.contentType === 'image/png' &&
        !file.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      )
        return error('/fileName', 'NOT_PNG', 'not a PNG file');
      if (
        a.contentType === 'image/jpeg' &&
        !(file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff)
      )
        return error('/fileName', 'NOT_JPEG', 'not a JPEG file');
      if (a.contentType === 'image/webp' && !isWebp(file))
        return error('/fileName', 'NOT_WEBP', 'not a WebP file');
      const size = imageSize(a.contentType, file.subarray(0, 65536));
      if (!size) return error('/fileName', 'IMAGE_HEADER', 'the image header cannot be read');
      if (
        size.width < 1 ||
        size.height < 1 ||
        size.width > limits.maxImageSide ||
        size.height > limits.maxImageSide
      )
        error(
          '/fileName',
          'IMAGE_TOO_LARGE',
          `${size.width}x${size.height}; at most ${limits.maxImageSide}x${limits.maxImageSide}`,
        );
    }
    result.assets.push({
      assetRef: a.assetRef,
      fileName: a.fileName,
      contentType: a.contentType,
      bytes,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      alt: a.alt,
      caption: a.caption,
      links: a.links,
    });
  });
  return result;
}
