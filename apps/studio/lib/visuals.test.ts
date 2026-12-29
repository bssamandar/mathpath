import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COMPONENTS,
  configFields,
  issuesUnder,
  nextActions,
  parseJson,
  setField,
  starterFor,
  toDraft,
  toInput,
} from './visuals';

const examples = resolve(__dirname, '../../../docs/guides/examples');
const read = (n: string) => JSON.parse(readFileSync(resolve(examples, n), 'utf8'));

describe('starters', () => {
  it('cover all 26 components and match the documented examples', () => {
    expect(COMPONENTS).toHaveLength(26);
    const docs = [read('all-components.visual.json'), read('extra-components.visual.json')];
    for (const component of COMPONENTS) {
      const found = docs
        .flatMap((d) => d.assets.map((a: Record<string, unknown>) => ({ v: d.handoffVersion, a })))
        .find((x) => x.a.component === component)!;
      const input = toInput(starterFor(component));
      expect(input.ok).toBe(true);
      if (!input.ok) continue;
      const { externalRef, ...rest } = input.input.asset;
      const want = { ...found.a };
      delete want.externalRef;
      delete want.topicSlug;
      expect(externalRef).toBe(`${component.replace(/_/g, '-')}-1`);
      expect(rest).toEqual(want);
      expect(input.input.handoffVersion).toBe(found.v);
    }
  });
});

describe('draft round trip', () => {
  it('keeps v2 fields as JSON text and restores them', () => {
    const asset = read('generated-triangle.visual.json').assets[0];
    const draft = toDraft(asset, 2);
    expect(JSON.parse(draft.json.variables)).toEqual(asset.variables);
    const out = toInput(draft);
    expect(out.ok && out.input.asset.responseSpec).toEqual(asset.responseSpec);
    expect(out.ok && out.input.asset.bindings).toEqual(asset.bindings);
  });

  it('names the JSON field that does not parse', () => {
    const draft = starterFor('triangle_area');
    draft.json.bindings = '[{';
    expect(toInput(draft)).toMatchObject({ ok: false, field: 'bindings' });
  });

  it('adds questionRef and sceneStartSecond only where they belong', () => {
    const d = starterFor('number_line');
    d.questionRef = 'q-1';
    d.sceneStartSecond = '12';
    d.notes = 'eslatma';
    const topic = toInput(d);
    expect(topic.ok && 'questionRef' in topic.input.asset).toBe(false);
    d.placement = 'question_visual';
    const q = toInput(d);
    expect(q.ok && q.input.asset.questionRef).toBe('q-1');
    d.placement = 'video_visual';
    const s = toInput(d);
    expect(s.ok && s.input.asset.sceneStartSecond).toBe(12);
    expect(s.ok && s.input.asset.notes).toBe('eslatma');
  });

  it('fails clearly for an unknown starter', () => {
    expect(() => starterFor('nope')).toThrow('no starter');
  });
});

describe('config form', () => {
  const config = {
    base: 8,
    showGrid: false,
    unit: 'cm',
    label: { 'uz-Latn': 'a', ru: 'b' },
    list: [1],
  };
  const fields = configFields(config);
  const by = (k: string) => fields.find((f) => f.key === k)!;

  it('picks an input kind per key', () => {
    expect(fields.map((f) => f.kind)).toEqual(['number', 'boolean', 'text', 'bilingual', 'json']);
  });

  it('sets each kind', () => {
    expect(setField(config, by('base'), '10,5').config.base).toBe(10.5);
    expect(setField(config, by('showGrid'), true).config.showGrid).toBe(true);
    expect(setField(config, by('unit'), 'm').config.unit).toBe('m');
    expect(setField(config, by('label'), 'v', 'ru').config.label).toEqual({
      'uz-Latn': 'a',
      ru: 'v',
    });
    expect(setField(config, by('list'), '[1,2]').config.list).toEqual([1, 2]);
  });

  it('keeps the old value for a half-typed number or broken JSON', () => {
    expect(setField(config, by('base'), '1.').error).toBeNull();
    const bad = setField(config, by('base'), 'x');
    expect(bad.error).toBe('number');
    expect(bad.config).toBe(config);
    expect(setField(config, by('list'), '[1,').error).toBeTruthy();
    expect(() => setField(config, by('label'), 'x')).toThrow();
    expect(parseJson('{').ok).toBe(false);
  });
});

describe('issues and actions', () => {
  it('filters issues under a pointer', () => {
    const list = [
      { severity: 'error' as const, pointer: '/assets/0/config/base', code: 'A', message: '' },
      { severity: 'error' as const, pointer: '/assets/0/configX', code: 'B', message: '' },
    ];
    expect(issuesUnder(list, '/assets/0/config').map((i) => i.code)).toEqual(['A']);
  });

  it('offers the next step by status', () => {
    expect(nextActions('draft')).toEqual(['save', 'submit']);
    expect(nextActions('in_review')).toEqual(['review']);
    expect(nextActions('approved')).toEqual(['publish']);
    expect(nextActions('published')).toEqual([]);
  });
});
