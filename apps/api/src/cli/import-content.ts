/**
 * Imports chapter JSON files (and visual sidecars) made from a textbook
 * (docs/guides/content-import.md):
 *
 *   node dist/cli/import-content.js --check 01-natural-numbers.json
 *   node dist/cli/import-content.js --check 04-triangle-area.json --visual 04-triangle-area.visual.json
 *   node dist/cli/import-content.js --dry-run --actor <phone> 04.json --visual 04.visual.json
 *   node dist/cli/import-content.js --actor <phone> [--publish-questions] 04.json --visual 04.visual.json
 *   node dist/cli/import-content.js --check 04.json --media assets/assets-index.json
 *
 * `--check` reads no database. `--dry-run` reads it and writes nothing. An
 * import needs DATABASE_URL and an active admin as `--actor`; every change is
 * audited as theirs and lands as a draft. `--report <file>` writes the same
 * result as JSON. Exit code 1 when anything was wrong.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { loadConfig } from '@mathpath/config';
import { createDb, type Role } from '@mathpath/db';
import { mediaEnvSchema, objectStoreFromEnv, type ObjectStore } from '@mathpath/media';
import { createMetrics } from '@mathpath/observability';
import { AuditService } from '../audit/audit.service';
import { SystemClock } from '../common/clock';
import {
  type ChapterFile,
  checkChapterFile,
  IMPORT_ROLES,
  type ImportReport,
  importChapter,
  inventoryChapter,
  refConflicts,
} from '../content/importer';
import { checkAssetsIndex, hasMediaErrors, type MediaCheck } from '../content/media/assets-index';
import { applyMediaImport, planMediaImport } from '../content/media/import';
import { QuestionStudioService } from '../content/question-studio.service';
import { StructureService } from '../content/structure.service';
import { StudioService } from '../content/studio.service';
import { checkSidecar, hasErrors, type Issue, type SidecarCheck } from '../content/visual/check';
import { applyVisualImport, planVisualImport, type VisualPlan } from '../content/visual/import';

const HELP = `Usage: import-content [options] <chapter.json>... [--visual <sidecar.visual.json>]

  --check               validate only; reads no database
  --dry-run             read the database, say what an import would do, write nothing
  --actor <phone>       an active admin (needed to import or dry-run)
  --visual <file>       the visual sidecar of the chapter file given
  --publish-questions   also publish the question templates that pass (chapter file only)
  --media <file>        an assets-index.json; the files it lists sit next to it
  --report <file>       write the result as JSON
  --allow-ref-changes   import even when a topic has stored question refs the file no longer
                        lists and new ones it adds (old and new would coexist)
  --help                this text
`;

interface Args {
  check: boolean;
  dryRun: boolean;
  actor: string | null;
  publishQuestions: boolean;
  allowRefChanges: boolean;
  visual: string | null;
  media: string | null;
  report: string | null;
  files: string[];
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    check: false,
    dryRun: false,
    actor: null,
    publishQuestions: false,
    allowRefChanges: false,
    visual: null,
    media: null,
    report: null,
    files: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--check') args.check = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--allow-ref-changes') args.allowRefChanges = true;
    else if (a === '--publish-questions') args.publishQuestions = true;
    else if (a === '--actor') args.actor = argv[++i] ?? null;
    else if (a === '--visual') args.visual = argv[++i] ?? null;
    else if (a === '--media') args.media = argv[++i] ?? null;
    else if (a === '--report') args.report = argv[++i] ?? null;
    else if (a === '--help' || a === '-h') {
      console.warn(HELP);
      process.exit(0);
    } else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else args.files.push(a);
  }
  if (args.files.length === 0 && !args.visual && !args.media)
    throw new Error('give at least one JSON file');
  if ((args.visual || args.media) && args.files.length > 1)
    throw new Error('--visual and --media go with exactly one chapter file');
  if (args.check && args.dryRun) throw new Error('use --check or --dry-run, not both');
  if (!args.check && !args.actor) throw new Error('--actor <phone number> is required');
  return args;
}

const readJson = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, 'utf8'));

function printIssues(issues: readonly Issue[]): void {
  for (const i of issues) {
    const who = [i.externalRef, i.topicSlug].filter(Boolean).join(' ');
    console.warn(
      `  - ${i.severity.toUpperCase()} ${i.code} ${i.pointer || '/'}${who ? ` (${who})` : ''}: ${i.message}`,
    );
  }
}

function printMediaIssues(
  issues: readonly { severity: string; code: string; pointer: string; message: string }[],
): void {
  for (const i of issues)
    console.warn(`  - ${i.severity.toUpperCase()} ${i.code} ${i.pointer || '/'}: ${i.message}`);
}

interface Report {
  mode: 'check' | 'dry-run' | 'import';
  ok: boolean;
  files: Record<string, unknown>[];
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const rules = loadConfig();
  const clock = new SystemClock();
  const report: Report = {
    mode: args.check ? 'check' : args.dryRun ? 'dry-run' : 'import',
    ok: true,
    files: [],
  };
  let failed = false;
  const finish = async (): Promise<number> => {
    report.ok = !failed;
    if (args.report) await writeFile(args.report, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    return failed ? 1 : 0;
  };

  // The chapter files, checked first; sampling a template reads no database.
  const checker = new QuestionStudioService(null as never, null as never, clock, rules.content);
  const chapters: { path: string; file: ChapterFile | null; problems: string[] }[] = [];
  for (const path of args.files) {
    const { file, problems } = checkChapterFile(await readJson(path), checker);
    chapters.push({ path, file, problems });
  }
  let sidecar: SidecarCheck | null = null;
  if (args.visual) {
    sidecar = checkSidecar(await readJson(args.visual), args.visual, chapters[0]?.file ?? null);
  }

  let media: MediaCheck | null = null;
  if (args.media) {
    const dir = dirname(args.media);
    const limits = {
      maxImageBytes: rules.content.media.maxImageBytes,
      maxImageSide: rules.content.media.maxImageSide,
      maxVideoBytes: rules.content.video.maxUploadBytes,
    };
    const files = new Map<string, Buffer>();
    const index = (await readJson(args.media)) as { assets?: { fileName?: unknown }[] };
    for (const a of Array.isArray(index?.assets) ? index.assets : []) {
      const name = a?.fileName;
      if (typeof name === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,98}$/.test(name))
        files.set(name, await readFile(join(dir, name)).catch(() => null as never));
    }
    media = checkAssetsIndex(index, (n) => files.get(n) ?? null, limits, chapters[0]?.file ?? null);
  }
  const reportMedia = (m: MediaCheck, file: string, extra: Record<string, unknown> = {}) => {
    const errors = m.issues.filter((i) => i.severity === 'error').length;
    console.warn(
      `${file}: ${errors > 0 ? `${errors} error(s)` : 'OK'}, ${m.assets.length} valid file(s)${m.referencesChecked ? '' : ' (links NOT checked: no chapter file given)'}`,
    );
    printMediaIssues(m.issues);
    report.files.push({
      file,
      kind: 'media',
      referencesChecked: m.referencesChecked,
      assets: m.assets.map((a) => ({
        assetRef: a.assetRef,
        contentType: a.contentType,
        sha256: a.sha256,
      })),
      issues: m.issues,
      ...extra,
    });
  };

  if (args.check) {
    for (const c of chapters) {
      console.warn(
        `${c.path}: ${c.problems.length === 0 ? 'OK' : `${c.problems.length} problem(s)`}`,
      );
      c.problems.forEach((p) => console.warn(`  - ${p}`));
      failed ||= c.problems.length > 0;
      report.files.push({ file: c.path, kind: 'chapter', problems: c.problems });
    }
    if (sidecar) {
      const errors = sidecar.issues.filter((i) => i.severity === 'error').length;
      const status = errors > 0 ? `${errors} error(s)` : 'OK';
      const note = sidecar.referencesChecked
        ? ''
        : ' (topics, questions and scenes NOT checked: no chapter file given)';
      console.warn(`${sidecar.file}: ${status}, ${sidecar.assets.length} valid asset(s)${note}`);
      printIssues(sidecar.issues);
      failed ||= hasErrors(sidecar.issues);
      report.files.push({
        file: sidecar.file,
        kind: 'visual',
        referencesChecked: sidecar.referencesChecked,
        assets: sidecar.assets.map((a) => ({
          externalRef: a.externalRef,
          topicSlug: a.topicSlug,
          component: a.component,
          mode: a.mode,
        })),
        issues: sidecar.issues,
      });
    }
    if (media) {
      reportMedia(media, args.media!);
      failed ||= hasMediaErrors(media.issues);
    }
    return finish();
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  const db = createDb({ connectionString, maxConnections: 2 });
  try {
    const user = await db
      .selectFrom('users')
      .select(['id', 'status'])
      .where('phone_e164', '=', args.actor!)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!user || user.status !== 'active') throw new Error('no active user with that phone number');
    const roles = (
      await db.selectFrom('user_roles').select('role').where('user_id', '=', user.id).execute()
    ).map((r) => r.role as Role);
    if (!IMPORT_ROLES.some((r) => roles.includes(r))) throw new Error('the actor is not an admin');
    const actor = { userId: user.id, roles };

    const audit = new AuditService(db, createMetrics('import'));
    const services = {
      db,
      structure: new StructureService(db, audit),
      studio: new StudioService(db, audit, clock, rules.content),
      questions: new QuestionStudioService(db, audit, clock, rules.content),
    };

    // Everything is checked and planned before the first write, so a bad sidecar
    // cannot leave a chapter half imported.
    const willExist = new Set(chapters[0]?.file?.topics.map((t) => t.slug) ?? []);
    let plan: VisualPlan | null = null;
    if (sidecar && !hasErrors(sidecar.issues))
      plan = await planVisualImport(db, sidecar, willExist);
    const planBlocked = plan ? hasErrors(plan.issues) : false;

    for (const c of chapters) {
      if (!c.file || c.problems.length > 0) {
        console.warn(`${c.path}: not imported, ${c.problems.length} problem(s)`);
        c.problems.forEach((p) => console.warn(`  - ${p}`));
        failed = true;
        report.files.push({ file: c.path, kind: 'chapter', imported: false, problems: c.problems });
        continue;
      }
      // Read-only: which stored question refs the file drops and which it adds.
      const inventory = await inventoryChapter(db, c.file);
      const conflicts = refConflicts(inventory);
      for (const t of conflicts) {
        console.warn(
          `  REF CHANGE ${t.topic}: ${t.stale.length} stored ref(s) not in the file, ${t.added.length} new; ` +
            `${t.likelyRenames.length} look like renames (e.g. ${t.likelyRenames[0]?.old ?? t.stale[0]} -> ${t.likelyRenames[0]?.new ?? t.added[0]})`,
        );
      }
      if (args.dryRun) {
        console.warn(`${c.path}: dry run, valid; nothing written`);
        report.files.push({
          file: c.path,
          kind: 'chapter',
          dryRun: true,
          topics: c.file.topics.length,
          refInventory: inventory,
          refConflicts: conflicts.map((t) => t.topic),
        });
        continue;
      }
      if (conflicts.length > 0 && !args.allowRefChanges) {
        console.warn(
          `${c.path}: not imported: old and new question refs would coexist in ${conflicts.length} topic(s). ` +
            'Migrate the refs first (docs/guides/content-ref-migration.md) or pass --allow-ref-changes.',
        );
        failed = true;
        report.files.push({
          file: c.path,
          kind: 'chapter',
          imported: false,
          reason: 'question refs changed',
          refInventory: inventory,
        });
        continue;
      }
      if ((sidecar && hasErrors(sidecar.issues)) || planBlocked) {
        console.warn(`${c.path}: not imported because its visual sidecar has errors`);
        failed = true;
        report.files.push({
          file: c.path,
          kind: 'chapter',
          imported: false,
          reason: 'visual sidecar has errors',
        });
        continue;
      }
      const result: ImportReport = await importChapter(services, actor, c.file, {
        publishQuestions: args.publishQuestions,
      });
      console.warn(`${c.path}: ${JSON.stringify(result.created)}`);
      console.warn(
        `  lessons saved: ${result.lessonsSaved.length}, unchanged: ${result.lessonsUnchanged.length}, published questions: ${result.published}`,
      );
      if (result.needVideo.length)
        console.warn(`  need a video in Studio: ${result.needVideo.join(', ')}`);
      result.skipped.forEach((s) => console.warn(`  skipped: ${s}`));
      result.problems.forEach((p) => console.warn(`  problem: ${p}`));
      failed ||= result.problems.length > 0;
      report.files.push({ file: c.path, kind: 'chapter', imported: true, ...result });
    }

    if (sidecar) {
      const issues = [...sidecar.issues, ...(plan?.issues ?? [])];
      console.warn(
        `${sidecar.file}: ${args.dryRun ? 'dry run' : 'import'}, ${sidecar.assets.length} asset(s)`,
      );
      printIssues(issues);
      if (hasErrors(issues)) failed = true;
      const entry: Record<string, unknown> = {
        file: sidecar.file,
        kind: 'visual',
        referencesChecked: sidecar.referencesChecked,
        issues,
      };
      if (plan && !hasErrors(issues)) {
        // A real import re-plans, because the chapter import above may have just created the topics.
        const fresh = args.dryRun ? plan : await planVisualImport(db, sidecar);
        entry.plan = fresh.items;
        if (hasErrors(fresh.issues)) {
          failed = true;
          printIssues(fresh.issues);
          entry.issues = [...issues, ...fresh.issues];
        } else if (!args.dryRun && !failed) {
          entry.applied = await applyVisualImport(db, audit, actor, sidecar, fresh);
        }
        const counts: Record<string, number> = {};
        for (const i of fresh.items) counts[i.action] = (counts[i.action] ?? 0) + 1;
        console.warn(`  ${args.dryRun ? 'would do' : 'result'}: ${JSON.stringify(counts)}`);
      }
      report.files.push(entry);
    }

    if (media) {
      const willExistTopics = new Set(chapters[0]?.file?.topics.map((t) => t.slug) ?? []);
      const mplan = hasMediaErrors(media.issues)
        ? null
        : await planMediaImport(db, media, args.dryRun ? willExistTopics : new Set());
      const issues = [...media.issues, ...(mplan?.issues ?? [])];
      const entry: Record<string, unknown> = {};
      if (mplan && !hasMediaErrors(issues)) {
        entry.plan = mplan.items;
        const counts: Record<string, number> = {};
        for (const i of mplan.items) counts[i.action] = (counts[i.action] ?? 0) + 1;
        console.warn(`  media ${args.dryRun ? 'would do' : 'plan'}: ${JSON.stringify(counts)}`);
        if (!args.dryRun && !failed) {
          const store: ObjectStore | null = objectStoreFromEnv(mediaEnvSchema.parse(process.env));
          if (!store)
            throw new Error('S3_ENDPOINT, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY must be set');
          try {
            entry.applied = await applyMediaImport(db, store, audit, actor, media);
          } finally {
            (store as { destroy?: () => void }).destroy?.();
          }
          console.warn(`  media result: ${JSON.stringify(entry.applied)}`);
        }
      }
      reportMedia({ ...media, issues }, args.media!, entry);
      failed ||= hasMediaErrors(issues);
    }
  } finally {
    await db.destroy();
  }
  return finish();
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
