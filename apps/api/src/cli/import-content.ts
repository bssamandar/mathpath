/**
 * Imports chapter JSON files made from a textbook (docs/guides/content-import.md):
 *
 *   node dist/cli/import-content.js --check file.json ...           (no database)
 *   node dist/cli/import-content.js --actor <phone> [--publish-questions] file.json ...
 *
 * Reads DATABASE_URL. The actor must be an active admin; every change is
 * audited as theirs. Prints a report and exits 1 if anything was wrong.
 */
import { readFile } from 'node:fs/promises';
import { loadConfig } from '@mathpath/config';
import { createDb, type Role } from '@mathpath/db';
import { createMetrics } from '@mathpath/observability';
import { AuditService } from '../audit/audit.service';
import { SystemClock } from '../common/clock';
import { checkChapterFile, IMPORT_ROLES, importChapter } from '../content/importer';
import { QuestionStudioService } from '../content/question-studio.service';
import { StructureService } from '../content/structure.service';
import { StudioService } from '../content/studio.service';

interface Args {
  check: boolean;
  actor: string | null;
  publishQuestions: boolean;
  files: string[];
}

function parseArgs(argv: string[]): Args {
  const args: Args = { check: false, actor: null, publishQuestions: false, files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--check') args.check = true;
    else if (a === '--publish-questions') args.publishQuestions = true;
    else if (a === '--actor') args.actor = argv[++i] ?? null;
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else args.files.push(a);
  }
  if (args.files.length === 0) throw new Error('give at least one JSON file');
  if (!args.check && !args.actor) throw new Error('--actor <phone number> is required');
  return args;
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const rules = loadConfig();
  const clock = new SystemClock();
  let failed = false;

  if (args.check) {
    // Sampling a template reads no database, so the checker needs none.
    const questions = new QuestionStudioService(null as never, null as never, clock, rules.content);
    for (const path of args.files) {
      const { problems } = checkChapterFile(JSON.parse(await readFile(path, 'utf8')), questions);
      console.warn(`${path}: ${problems.length === 0 ? 'OK' : `${problems.length} problem(s)`}`);
      problems.forEach((p) => console.warn(`  - ${p}`));
      failed ||= problems.length > 0;
    }
    return failed ? 1 : 0;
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
    for (const path of args.files) {
      const { file, problems } = checkChapterFile(
        JSON.parse(await readFile(path, 'utf8')),
        services.questions,
      );
      if (!file || problems.length > 0) {
        console.warn(`${path}: not imported, ${problems.length} problem(s)`);
        problems.forEach((p) => console.warn(`  - ${p}`));
        failed = true;
        continue;
      }
      const report = await importChapter(services, actor, file, {
        publishQuestions: args.publishQuestions,
      });
      console.warn(`${path}: ${JSON.stringify(report.created)}`);
      console.warn(
        `  lessons saved: ${report.lessonsSaved.length}, published questions: ${report.published}`,
      );
      if (report.needVideo.length)
        console.warn(`  need a video in Studio: ${report.needVideo.join(', ')}`);
      report.skipped.forEach((s) => console.warn(`  skipped: ${s}`));
      report.problems.forEach((p) => console.warn(`  problem: ${p}`));
      failed ||= report.problems.length > 0;
    }
  } finally {
    await db.destroy();
  }
  return failed ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
