/**
 * Writes the contracts for content authors (docs/contracts/) from the code:
 *
 *   node dist/cli/export-contracts.js [outDir]
 *
 * `contracts.test.ts` fails when the committed files differ from what this writes.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildContracts } from '../content/contracts';

async function main() {
  const root = resolve(__dirname, '../../../..');
  const out = process.argv[2] ?? join(root, 'docs/contracts');
  const source = JSON.parse(
    await readFile(join(root, 'docs/contracts/source/grade-5-topic-manifest.json'), 'utf8'),
  );
  await mkdir(out, { recursive: true });
  for (const [name, body] of Object.entries(buildContracts(source)))
    await writeFile(join(out, name), `${JSON.stringify(body, null, 2)}\n`, 'utf8');
  console.warn(`contracts written to ${out}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
