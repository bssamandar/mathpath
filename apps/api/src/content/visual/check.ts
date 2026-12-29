/**
 * Checking a visual sidecar, with or without the chapter file it belongs to.
 * Every problem names the file, a JSON Pointer, the asset and a code, so the
 * author (or the AI that wrote the file) can fix it without guessing.
 */
import { z } from 'zod';
import { contentHash } from '../documents';
import type { ChapterFile } from '../importer';
import { templateBody } from '@mathpath/questions';
import { choiceProblems } from '../../activities/choices';
import {
  asset,
  type ComponentName,
  NUMERIC_ANSWER,
  SLUG,
  V2_ONLY,
  type VisualAsset,
} from './handoff-v1';
import { type Binding, bindingList, bindingProblems, checkInstances } from './bindings';
import {
  checkExplore,
  checkGenerated,
  type Explore,
  exploreSchema,
  isChoiceSpec,
  KEYED_SPEC,
  type Generator,
  generatorSchema,
  type ResponseSpec,
  responseSpecSchema,
} from './generated';
import { expectedFor, semanticProblems } from './semantics';

const KEYED_COMPONENTS = new Set<string>(['drag_drop', 'matching_pairs', 'geometry_constructor']);

export interface Issue {
  severity: 'error' | 'warning';
  file: string;
  /** JSON Pointer into the file. */
  pointer: string;
  code: string;
  message: string;
  externalRef?: string;
  topicSlug?: string;
}

/** An asset in the form the database stores, whichever handoff format it came in. */
export interface CanonicalVisual {
  handoffVersion: 1 | 2;
  /** Handoff 2 only: how the picture follows the question's numbers. */
  bindings: Binding[] | null;
  /** Handoff 2 topic_activity: numbers drawn per learner. */
  generator: Generator | null;
  /** Handoff 2: the expression an answer exercise is graded against. */
  responseSpec: ResponseSpec | null;
  /** Handoff 2: sliders and read-outs of a parametric explore exercise. */
  explore: Explore | null;
  externalRef: string;
  topicSlug: string;
  component: string;
  placement: VisualAsset['placement'];
  mode: VisualAsset['mode'];
  prompt: VisualAsset['prompt'];
  config: Record<string, unknown>;
  expectedAnswer: { value: number; unit?: string } | null;
  questionRef: string | null;
  sceneStartSecond: number | null;
  notes: string | null;
  /** Same input, same hash: the importer's idempotency key. */
  hash: string;
}

export interface SidecarCheck {
  file: string;
  header: { trackSlug: string; courseSlug: string; chapterSlug: string } | null;
  assets: CanonicalVisual[];
  issues: Issue[];
  /** False when no chapter file was given: links to topics and questions were not verified. */
  referencesChecked: boolean;
}

const header = z.looseObject({
  handoffVersion: z.union([z.literal(1), z.literal(2)]),
  trackSlug: z.string().regex(SLUG),
  courseSlug: z.string().regex(SLUG),
  chapterSlug: z.string().regex(SLUG),
  assets: z.array(z.unknown()).min(1).max(500),
});

const pointer = (path: readonly PropertyKey[]): string =>
  path.length
    ? `/${path.map((p) => String(p).replace(/~/g, '~0').replace(/\//g, '~1')).join('/')}`
    : '';

export function canonical(
  a: VisualAsset,
  version: 1 | 2 = 1,
  bindings: Binding[] | null = null,
  generator: Generator | null = null,
  responseSpec: ResponseSpec | null = null,
  explore: Explore | null = null,
): CanonicalVisual {
  const body = {
    handoffVersion: version,
    externalRef: a.externalRef,
    topicSlug: a.topicSlug,
    component: a.component,
    placement: a.placement,
    mode: a.mode,
    prompt: a.prompt,
    config: a.config,
    expectedAnswer: a.expectedAnswer ?? null,
    questionRef: a.questionRef ?? null,
    sceneStartSecond: a.sceneStartSecond ?? null,
    notes: a.notes ?? null,
  };
  // Format 1 keeps the exact hash it always had, so re-importing an old file changes nothing.
  // Newer fields enter the hash only when present, so earlier hashes stay the same too.
  const hashed =
    version === 1
      ? body
      : {
          ...body,
          bindings,
          ...(generator ? { generator } : {}),
          ...(responseSpec ? { responseSpec } : {}),
          ...(explore ? { explore } : {}),
        };
  return { ...body, bindings, generator, responseSpec, explore, hash: contentHash(hashed) };
}

export function checkSidecar(
  raw: unknown,
  file: string,
  chapter: ChapterFile | null,
): SidecarCheck {
  const issues: Issue[] = [];
  const add = (i: Omit<Issue, 'file'>) => issues.push({ file, ...i });
  const result: SidecarCheck = {
    file,
    header: null,
    assets: [],
    issues,
    referencesChecked: chapter !== null,
  };

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    add({
      severity: 'error',
      pointer: '',
      code: 'NOT_AN_OBJECT',
      message: 'the file must hold one JSON object',
    });
    return result;
  }
  const top = header.safeParse(raw);
  if (!top.success) {
    for (const i of top.error.issues)
      add({ severity: 'error', pointer: pointer(i.path), code: 'SCHEMA', message: i.message });
    return result;
  }
  const extra = Object.keys(raw).filter(
    (k) => !['handoffVersion', 'trackSlug', 'courseSlug', 'chapterSlug', 'assets'].includes(k),
  );
  for (const k of extra)
    add({
      severity: 'error',
      pointer: `/${k}`,
      code: 'UNKNOWN_FIELD',
      message: `unknown field "${k}"`,
    });
  result.header = {
    trackSlug: top.data.trackSlug,
    courseSlug: top.data.courseSlug,
    chapterSlug: top.data.chapterSlug,
  };

  if (chapter) {
    const want = {
      trackSlug: chapter.track.slug,
      courseSlug: chapter.course.slug,
      chapterSlug: chapter.chapter.slug,
    };
    for (const key of Object.keys(want) as (keyof typeof want)[])
      if (top.data[key] !== want[key])
        add({
          severity: 'error',
          pointer: `/${key}`,
          code: 'CHAPTER_MISMATCH',
          message: `the sidecar says "${top.data[key]}" but the chapter file says "${want[key]}"`,
        });
  }

  /** Binding checks that need the question: its variables, then 20 generated instances. */
  function checkBindings(
    a: VisualAsset,
    list: Binding[],
    q: { type: string; body: Record<string, unknown> },
    names: ReadonlySet<string>,
    base: string,
    ctx: { externalRef: string; topicSlug: string },
  ) {
    const problems = bindingProblems(a.component as ComponentName, list, names);
    for (const p of problems)
      add({ severity: 'error', pointer: base + p.path, code: p.code, message: p.message, ...ctx });
    if (names.size === 0)
      add({
        severity: 'warning',
        pointer: `${base}/bindings`,
        code: 'BINDINGS_ON_FIXED_QUESTION',
        message: 'this question has no variables, so the bindings always give the same picture',
        ...ctx,
      });
    if (problems.length > 0) return;
    const body = templateBody.safeParse(q.body);
    if (!body.success) return; // the chapter file's own check reports the broken template
    const { failures, checked } = checkInstances(a, list, q.type as never, body.data);
    for (const f of failures.slice(0, 3))
      add({
        severity: 'error',
        pointer: `${base}/bindings`,
        code: 'BINDING_INSTANCE_INVALID',
        message: `for generated question ${f.seed} (${JSON.stringify(f.params)}): ${f.code}: ${f.message}`,
        ...ctx,
      });
    if (failures.length > 3)
      add({
        severity: 'error',
        pointer: `${base}/bindings`,
        code: 'BINDING_INSTANCE_INVALID',
        message: `${failures.length - 3} more of ${checked} generated questions cannot be drawn`,
        ...ctx,
      });
  }

  const topics = new Map(chapter?.topics.map((t) => [t.slug, t]));
  const questionRefs = new Set(
    chapter?.topics.flatMap((t) => t.questions.map((q) => q.externalRef)),
  );
  const seen = new Map<string, number>();

  top.data.assets.forEach((rawAsset, index) => {
    const base = `/assets/${index}`;
    const ref = (rawAsset as { externalRef?: unknown } | null)?.externalRef;
    const named = typeof ref === 'string' ? { externalRef: ref } : {};
    // Handoff 2 adds fields to an otherwise unchanged asset; each is checked on its own.
    let bindings: Binding[] | null = null;
    let generator: Generator | null = null;
    let responseSpec: ResponseSpec | null = null;
    let explore: Explore | null = null;
    let parametricAnswer = false;
    let bothSources = false;
    let forAsset: unknown = rawAsset;
    const rawMode = (rawAsset as { mode?: unknown } | null)?.mode;
    const fail = (
      key: string,
      path: readonly PropertyKey[],
      i: { code: string; message: string },
    ) =>
      add({
        severity: 'error',
        pointer: `${base}/${key}${pointer(path)}`,
        code: i.code === 'unrecognized_keys' ? 'UNKNOWN_FIELD' : 'SCHEMA',
        message: i.message,
        ...named,
      });
    if (top.data.handoffVersion === 2 && typeof rawAsset === 'object' && rawAsset !== null) {
      const {
        bindings: rawBindings,
        variables: rawVariables,
        constraints: rawConstraints,
        responseSpec: rawSpec,
        explore: rawExplore,
        ...rest
      } = rawAsset as Record<string, unknown>;
      forAsset = rest;
      if (rawBindings !== undefined) {
        const list = bindingList.safeParse(rawBindings);
        if (list.success) bindings = list.data;
        else for (const i of list.error.issues) fail('bindings', i.path, i);
      }
      if (rawVariables !== undefined || rawConstraints !== undefined) {
        const g = generatorSchema.safeParse({
          variables: rawVariables ?? {},
          constraints: rawConstraints ?? [],
        });
        if (g.success) generator = g.data;
        else for (const i of g.error.issues) fail('', i.path, i);
      }
      if (rawSpec !== undefined) {
        const r = responseSpecSchema.safeParse(rawSpec);
        if (r.success) responseSpec = r.data;
        else for (const i of r.error.issues) fail('responseSpec', i.path, i);
      }
      if (rawExplore !== undefined) {
        const e = exploreSchema.safeParse(rawExplore);
        if (e.success) explore = e.data;
        else for (const i of e.error.issues) fail('explore', i.path, i);
      }
      // A generated answer exercise has no stored expectedAnswer: parse it as the exercise
      // it is, then give it back its mode. The answer comes from responseSpec.
      if ((generator || responseSpec) && rawMode === 'answer') {
        const { expectedAnswer: fixed, ...withoutKey } = rest;
        forAsset = { ...withoutKey, mode: 'explore' };
        parametricAnswer = responseSpec !== null && !(responseSpec.type in KEYED_SPEC);
        bothSources = responseSpec !== null && fixed !== undefined;
      }
    }
    const parsed = asset.safeParse(forAsset);
    if (!parsed.success) {
      for (const i of parsed.error.issues)
        add({
          severity: 'error',
          pointer: base + pointer(i.path),
          code: i.code === 'unrecognized_keys' ? 'UNKNOWN_FIELD' : 'SCHEMA',
          message: i.message,
          ...named,
        });
      return;
    }
    const a = parsed.data;
    const ctx = { externalRef: a.externalRef, topicSlug: a.topicSlug };
    const answerMode = parametricAnswer || rawMode === 'answer';
    const rule = (pointerKey: string, code: string, message: string) =>
      add({ severity: 'error', pointer: `${base}${pointerKey}`, code, message, ...ctx });
    if (top.data.handoffVersion === 1 && (V2_ONLY as readonly string[]).includes(a.component))
      rule(
        '/component',
        'COMPONENT_NEEDS_V2',
        `${a.component} is part of handoff format 2: set "handoffVersion": 2`,
      );
    if (bindings && a.placement === 'video_visual')
      rule(
        '/bindings',
        'BINDINGS_NOT_ALLOWED',
        'bindings work on a question_visual or a generated topic_activity',
      );
    if (generator && a.placement !== 'topic_activity')
      rule(
        '/variables',
        'GENERATOR_NOT_ALLOWED',
        'variables and constraints belong to a topic_activity',
      );
    if (explore) {
      if (a.placement !== 'topic_activity')
        rule('/explore', 'EXPLORE_ONLY_ACTIVITY', 'explore belongs to a topic_activity');
      if (rawMode !== 'explore')
        rule('/mode', 'EXPLORE_MODE', 'a parametric explore exercise has mode "explore"');
      if (generator || responseSpec)
        rule(
          '/explore',
          'EXPLORE_WITH_GENERATOR',
          'explore (sliders) and variables/responseSpec (drawn tasks) cannot be combined',
        );
      if (!bindings?.length)
        rule('/bindings', 'EXPLORE_NEEDS_BINDINGS', 'sliders need bindings to move the picture');
    }
    if (bindings && a.placement === 'topic_activity' && !generator && !explore)
      rule(
        '/bindings',
        'BINDINGS_NEED_GENERATOR',
        'a topic_activity needs variables for its bindings to follow',
      );
    const typed = responseSpec?.type === 'numeric' || responseSpec?.type === 'fraction';
    if (responseSpec && typed && !generator)
      rule(
        '/responseSpec',
        'RESPONSE_SPEC_NEEDS_GENERATOR',
        'responseSpec grades a generated exercise: add variables',
      );
    if (responseSpec && responseSpec.type in KEYED_SPEC) {
      if (a.component !== KEYED_SPEC[responseSpec.type])
        rule(
          '/responseSpec/type',
          'RESPONSE_SPEC_COMPONENT',
          `responseSpec type ${responseSpec.type} belongs to component ${KEYED_SPEC[responseSpec.type]}`,
        );
      if (rawMode === 'answer')
        rule(
          '/mode',
          'RESPONSE_SPEC_ONLY_ANSWER',
          `${a.component} is graded from its own config: use mode "explore"`,
        );
    } else if (responseSpec && rawMode !== 'answer')
      rule(
        '/responseSpec',
        'RESPONSE_SPEC_ONLY_ANSWER',
        'responseSpec only belongs to mode "answer"',
      );
    if (responseSpec && isChoiceSpec(responseSpec) && KEYED_COMPONENTS.has(a.component))
      rule(
        '/responseSpec',
        'RESPONSE_SPEC_HOST',
        `${a.component} has its own grading; use a picture component to host a choice`,
      );
    if (responseSpec && isChoiceSpec(responseSpec) && !generator) {
      const bad = choiceProblems(responseSpec as never, {});
      if (bad) rule('/responseSpec', 'CHOICE_INVALID', bad);
    }
    if (generator && rawMode === 'answer' && !responseSpec)
      rule(
        '/responseSpec',
        'ANSWER_SOURCE',
        'a generated answer exercise needs responseSpec (a fixed expectedAnswer would not follow the numbers)',
      );
    if (bothSources)
      rule('/expectedAnswer', 'ANSWER_SOURCE', 'give responseSpec or expectedAnswer, not both');
    if (typed && parametricAnswer && !(NUMERIC_ANSWER as readonly string[]).includes(a.component))
      rule('/mode', 'ANSWER_COMPONENT', `${a.component} has no numeric answer mode`);
    if (answerMode && responseSpec && a.placement !== 'topic_activity')
      rule('/mode', 'ANSWER_PLACEMENT', 'only a topic_activity can be an answer exercise');
    if (a.externalRef.length < 3 || a.externalRef.length > 80)
      add({
        severity: 'error',
        pointer: `${base}/externalRef`,
        code: 'EXTERNAL_REF_LENGTH',
        message: 'externalRef must be 3 to 80 characters; it is never shortened for you',
        ...ctx,
      });
    if (seen.has(a.externalRef))
      add({
        severity: 'error',
        pointer: `${base}/externalRef`,
        code: 'DUPLICATE_EXTERNAL_REF',
        message: `externalRef is also used by assets/${seen.get(a.externalRef)}`,
        ...ctx,
      });
    seen.set(a.externalRef, index);
    if (questionRefs.has(a.externalRef))
      add({
        severity: 'error',
        pointer: `${base}/externalRef`,
        code: 'REF_NAMESPACE_COLLISION',
        message: 'the same externalRef names a question in the chapter file',
        ...ctx,
      });

    for (const p of semanticProblems(parametricAnswer ? { ...a, mode: 'answer' } : a))
      add({
        severity: p.severity,
        pointer: base + p.path,
        code: p.code,
        message: p.message,
        ...ctx,
      });

    if (chapter) {
      const topic = topics.get(a.topicSlug);
      if (!topic) {
        add({
          severity: 'error',
          pointer: `${base}/topicSlug`,
          code: 'TOPIC_NOT_FOUND',
          message: `the chapter file has no topic "${a.topicSlug}"`,
          ...ctx,
        });
      } else {
        if (a.placement === 'question_visual') {
          const q = topic.questions.find((x) => x.externalRef === a.questionRef);
          if (!q)
            add({
              severity: 'error',
              pointer: `${base}/questionRef`,
              code: 'QUESTION_NOT_FOUND',
              message: `topic "${a.topicSlug}" has no question "${a.questionRef}"`,
              ...ctx,
            });
          else {
            const names = new Set(Object.keys(q.body.variables ?? {}));
            if (names.size > 0 && !bindings)
              add({
                severity: 'error',
                pointer: `${base}/questionRef`,
                code: 'FIXED_VISUAL_ON_DYNAMIC_QUESTION',
                message:
                  top.data.handoffVersion === 2
                    ? 'this question changes its numbers, so the picture needs "bindings" that follow them'
                    : 'this question changes its numbers, so a fixed picture would not match; handoff format 2 binds a picture to the question numbers',
                ...ctx,
              });
            if (bindings) checkBindings(a, bindings, q, names, base, ctx);
          }
        }
        if (a.placement === 'video_visual') {
          const scenes = (topic.videoScript as { scenes?: { startSecond?: unknown }[] } | undefined)
            ?.scenes;
          if (!Array.isArray(scenes) || !scenes.some((s) => s.startSecond === a.sceneStartSecond))
            add({
              severity: 'error',
              pointer: `${base}/sceneStartSecond`,
              code: 'SCENE_NOT_FOUND',
              message: `topic "${a.topicSlug}" has no video scene starting at ${a.sceneStartSecond}`,
              ...ctx,
            });
        }
      }
    }
    // Recompute once so a failure here shows up as a problem on this asset, not as a crash later.
    if (a.mode === 'answer') {
      try {
        expectedFor(a);
      } catch {
        /* reported by semanticProblems */
      }
    }
    if (explore && bindings?.length && a.placement === 'topic_activity') {
      const names = new Set(explore.parameters.map((p) => p.name));
      const problems = bindingProblems(a.component as ComponentName, bindings, names);
      for (const p of problems)
        add({
          severity: 'error',
          pointer: base + p.path,
          code: p.code,
          message: p.message,
          ...ctx,
        });
      if (problems.length === 0) {
        const failures = checkExplore(a.component as ComponentName, a.config, bindings, explore);
        for (const f of failures.slice(0, 3))
          add({
            severity: 'error',
            pointer: `${base}/explore`,
            code: 'EXPLORE_POSITION_INVALID',
            message: `at ${JSON.stringify(f.values)}: ${f.code}: ${f.message}`,
            ...ctx,
          });
      }
    }
    // Numbers drawn per learner: every sampled instance must draw correctly. This needs no chapter file.
    if (generator && a.placement === 'topic_activity') {
      const names = new Set(Object.keys(generator.variables));
      const problems = bindings
        ? bindingProblems(a.component as ComponentName, bindings, names)
        : [];
      for (const p of problems)
        add({
          severity: 'error',
          pointer: base + p.path,
          code: p.code,
          message: p.message,
          ...ctx,
        });
      if (problems.length === 0) {
        try {
          const run = checkGenerated(
            a,
            generator,
            bindings,
            responseSpec,
            responseSpec && isChoiceSpec(responseSpec)
              ? (params) => choiceProblems(responseSpec as never, params)
              : undefined,
          );
          for (const f of run.failures.slice(0, 3))
            add({
              severity: 'error',
              pointer: `${base}/variables`,
              code:
                f.code === 'BINDING_ANSWER_MISMATCH' ||
                f.code === 'UNIT_MISMATCH' ||
                f.code === 'CHOICE_INVALID'
                  ? f.code
                  : 'BINDING_INSTANCE_INVALID',
              message: `for generated exercise ${f.seed} (${JSON.stringify(f.params)}): ${f.code}: ${f.message}`,
              ...ctx,
            });
          if (run.failures.length > 3)
            add({
              severity: 'error',
              pointer: `${base}/variables`,
              code: 'BINDING_INSTANCE_INVALID',
              message: `${run.failures.length - 3} more of ${run.checked} generated exercises fail`,
              ...ctx,
            });
          if (typed && !run.crossChecked && run.failures.length === 0)
            add({
              severity: 'warning',
              pointer: `${base}/responseSpec`,
              code: 'ANSWER_NOT_CROSS_CHECKED',
              message: `${a.component} cannot recompute an answer from its picture, so the responseSpec answer was not compared with the drawing`,
              ...ctx,
            });
        } catch (error) {
          add({
            severity: 'error',
            pointer: `${base}/variables`,
            code: 'GENERATOR',
            message: (error as Error).message,
            ...ctx,
          });
        }
      }
    }
    result.assets.push(
      canonical(
        parametricAnswer ? { ...a, mode: 'answer' } : a,
        top.data.handoffVersion,
        bindings,
        generator,
        responseSpec,
        explore,
      ),
    );
  });

  if (!chapter)
    add({
      severity: 'warning',
      pointer: '',
      code: 'REFERENCES_NOT_CHECKED',
      message: 'no chapter file was given: topics, questions and video scenes were not checked',
    });
  return result;
}

export const hasErrors = (issues: readonly Issue[]): boolean =>
  issues.some((i) => i.severity === 'error');
