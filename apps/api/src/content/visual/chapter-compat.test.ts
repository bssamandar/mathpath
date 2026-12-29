/**
 * Component support for chapters 5, 11, 12 and 13 (Codex QA item 8). Each
 * fixture is a minimal test asset written here, not content: it shows that a
 * feature those chapters need passes the importer's checks (or is refused
 * with a named reason). The renderer side is in apps/web activity-render tests.
 */
import { describe, expect, it } from 'vitest';
import { PROBES } from '../../../test/fixtures/compat-assets';
import { checkSidecar } from './check';

const bi = (a: string) => ({ 'uz-Latn': a, ru: a });
type Asset = Record<string, unknown>;

function errors(asset: Asset, version = 2): string[] {
  const doc = {
    handoffVersion: version,
    trackSlug: 'school-maths',
    courseSlug: 'grade-5',
    chapterSlug: 'compat',
    assets: [
      {
        externalRef: 'compat-one',
        topicSlug: 'demo-topic',
        placement: 'topic_activity',
        prompt: bi('Savol {a}'),
        ...asset,
      },
    ],
  };
  return checkSidecar(doc, 'compat.visual.json', null)
    .issues.filter((i) => i.severity === 'error')
    .map((i) => `${i.code} ${i.pointer}`);
}

describe('chapters 5, 11, 12, 13: component support', () => {
  for (const [name, asset] of Object.entries(PROBES)) {
    it(`accepts: ${name}`, () => {
      expect(errors(asset)).toEqual([]);
    });
  }

  it('refuses counting cubes from a flat view, and a wrong count', () => {
    const solid = PROBES['ch5 geometry_3d counted (fixed answer)']!;
    expect(errors({ ...solid, config: { ...(solid.config as object), view: 'front' } })).toContain(
      'VIEW_NOT_COUNTABLE /assets/0/config/view',
    );
    expect(errors({ ...solid, expectedAnswer: { value: 5 } }).join()).toMatch(/ANSWER_MISMATCH/);
  });

  it('checks volume conversions exactly, including cm3, dm3 and m3', () => {
    const conv = (from: string, to: string, value: number, answer: number) =>
      errors({
        component: 'unit_conversion',
        mode: 'answer',
        config: { quantity: 'volume', from, to, value },
        expectedAnswer: { value: answer, unit: to },
      });
    expect(conv('cm3', 'ml', 250, 250)).toEqual([]);
    expect(conv('m3', 'l', 2, 2000)).toEqual([]);
    expect(conv('dm3', 'cm3', 3, 3000)).toEqual([]);
    expect(conv('m3', 'l', 2, 200).join()).toMatch(/ANSWER_MISMATCH/);
  });
});
