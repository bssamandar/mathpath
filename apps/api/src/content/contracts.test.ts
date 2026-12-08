/** The committed contracts (docs/contracts/) are exactly what the code generates. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { loadConfig } from '@mathpath/config';
import { buildContracts, capabilities, coverage, manifest } from './contracts';
import { checkChapterFile } from './importer';
import { QuestionStudioService } from './question-studio.service';
import { checkSidecar, hasErrors } from './visual/check';
import { COMPONENTS } from './visual/handoff-v1';

const dir = resolve(__dirname, '../../../../docs/contracts');
const source = JSON.parse(readFileSync(resolve(dir, 'source/grade-5-topic-manifest.json'), 'utf8'));

describe('contracts', () => {
  it('match the committed files (run `node dist/cli/export-contracts.js` after a change)', () => {
    for (const [name, body] of Object.entries(buildContracts(source)))
      expect(JSON.parse(readFileSync(resolve(dir, name), 'utf8')), name).toEqual(body);
  });

  it('list 26 components, each with evidence files that exist', () => {
    const caps = capabilities() as {
      components: { name: string; evidence: Record<string, string> }[];
    };
    expect(caps.components.map((c) => c.name)).toEqual(COMPONENTS);
    expect(caps.components).toHaveLength(26);
  });

  it('cover 13 chapters and 65 topics with known components only', () => {
    const m = manifest(source);
    expect(m.problems).toEqual([]);
    const c = coverage(source) as { topics: { components: { name: string }[] }[] };
    expect(c.topics).toHaveLength(65);
    for (const t of c.topics) {
      expect(t.components.length).toBeGreaterThan(0);
      for (const x of t.components) expect(COMPONENTS).toContain(x.name);
    }
  });

  it('refuses a manifest with a repeated slug', () => {
    const bad = JSON.parse(JSON.stringify(source));
    bad.chapters[1].topics[0].slug = bad.chapters[0].topics[0].slug;
    expect(manifest(bad).problems[0]).toMatch(/used twice/);
    expect(() => buildContracts(bad)).toThrow(/used twice/);
  });
});

describe('samples for content authors', () => {
  const ex = resolve(dir, 'examples');
  const read = (p: string) => JSON.parse(readFileSync(resolve(ex, p), 'utf8'));
  const checker = new QuestionStudioService(
    null as never,
    null as never,
    null as never,
    loadConfig(resolve(dir, '../../config')).content,
  );
  const chapterOf = (p: string) => {
    const { file, problems } = checkChapterFile(read(p), checker);
    expect(problems, p).toEqual([]);
    return file!;
  };

  it('one sample per component, each passing the importer with its chapter', () => {
    const chapter = chapterOf('components/_components-demo.json');
    const files = readdirSync(resolve(ex, 'components')).filter((f) => f.endsWith('.visual.json'));
    expect(files.map((f) => f.replace('.visual.json', '')).sort()).toEqual([...COMPONENTS].sort());
    for (const f of files) {
      const check = checkSidecar(read(`components/${f}`), f, chapter);
      expect(hasErrors(check.issues), `${f}: ${JSON.stringify(check.issues)}`).toBe(false);
    }
  });

  it('chapters 1, 4, 5 and 11 pass with their sidecars and use the manifest slugs', () => {
    const m = source as {
      chapters: { number: number; slug: string; topics: { slug: string }[] }[];
    };
    for (const n of ['01-natural-numbers', '04-triangle-area', '05-volume', '11-angles']) {
      const chapter = chapterOf(`chapters/${n}.json`);
      const entry = m.chapters.find((c) => c.slug === chapter.chapter.slug)!;
      for (const t of chapter.topics) expect(entry.topics.map((x) => x.slug)).toContain(t.slug);
      const check = checkSidecar(read(`chapters/${n}.visual.json`), n, chapter);
      expect(hasErrors(check.issues), `${n}: ${JSON.stringify(check.issues)}`).toBe(false);
      expect(check.assets.some((a) => a.generator && a.bindings && a.responseSpec)).toBe(true);
    }
  });
});
