# Renaming content refs in a database that already has content

The reviewed chapter 4 files rename 51 question refs, 17 in each of three
topics: `g5-<topic>-q-NNN` became `g5-<topic>-q-full-NNN` in
`triangle-base-height`, `find-triangle-area` and `composite-shape-area`
(list: Codex QA `database-test-report.json`, `legacy.mapping`).

Importing such a file into a database that holds the old refs would not
update them: the importer matches questions by `(topic, external_ref)`, so it
would add 51 new templates next to the 51 old ones and every pool would
offer both. This guide is the plan for doing it safely. **It has not been run
against any real database.** The QA run used a fresh database only, so the
state of staging, the test server or production is unknown until step 1 is
run there.

## What a ref is attached to

| Table                                    | Holds                               | Changes on rename                                        |
| ---------------------------------------- | ----------------------------------- | -------------------------------------------------------- |
| `question_templates.external_ref`        | the ref itself                      | yes: the only column that changes                        |
| `question_template_versions.template_id` | uuid of the template                | no (uuid kept, versions kept, published version kept)    |
| `attempt_items.template_version_id`      | learners' answers, scores           | no (points at the version uuid)                          |
| `media_links.question_template_id`       | pictures linked to a question       | no (uuid)                                                |
| `visual_asset_revisions.question_ref`    | `question_visual` pictures by ref   | yes, but published revisions are immutable: new revision |
| `progress`, mastery, XP, `audit_log`     | learner history and the audit chain | no, never rewritten                                      |

So a rename is one `UPDATE` of `question_templates.external_ref` per pair,
plus a new visual revision for each picture that names an old ref. No uuid,
version number, attempt, progress row or media object changes.

## Steps

1. **Inventory, read-only.** On a copy of the target database (staging
   snapshot), run the import as a dry run. It reads only, and lists per topic
   the stored refs the file no longer has, the refs it adds and the pairs that
   look like renames (same trailing number):

   ```bash
   node apps/api/dist/cli/import-content.js --dry-run --actor <admin phone> \
     04-triangle-area.json --visual 04-triangle-area.visual.json --report inventory.json
   ```

   `inventory.json` → `files[].refInventory`, `files[].refConflicts`. Also count,
   read-only, what hangs on each old template (versions, attempt items, media
   links) so the after-check has numbers to compare.

2. **Stop on conflict.** A real import now refuses a chapter when a topic has
   both stale and new refs (`not imported: old and new question refs would
coexist`). Decide per pair: rename (same question, new name) or retire (a
   different question). If **both** an old and its new ref already exist in
   the database (someone imported the new file with `--allow-ref-changes`),
   stop: that needs a person to choose which template keeps the history; do
   not merge automatically.

3. **Rename in one transaction**, only for pairs confirmed in step 2, on the
   snapshot first:

   ```sql
   BEGIN;
   -- one row per pair; the WHERE also checks the topic and that the new ref is free
   UPDATE question_templates q
      SET external_ref = m.new_ref
     FROM ref_map m
     JOIN topics t ON t.slug = m.topic
    WHERE q.topic_id = t.id
      AND q.external_ref = m.old_ref
      AND NOT EXISTS (SELECT 1 FROM question_templates x
                       WHERE x.topic_id = t.id AND x.external_ref = m.new_ref);
   -- expect exactly 51 rows; otherwise ROLLBACK
   INSERT INTO audit_log ... -- one 'question.ref_renamed' entry per pair, through AuditService
   COMMIT;
   ```

   In practice this runs as a small admin CLI using `AuditService`, so the
   audit hash chain stays valid (`verifyAuditChain`). Writing `audit_log` by
   hand would break the chain.

4. **Re-import** the reviewed files normally. The questions now match by ref
   and are left alone; unchanged lesson drafts are not rewritten (no-op
   re-import), and visual assets that point at the new refs get new draft
   revisions that go through review as usual.

5. **After-check** on the snapshot: same template uuids and counts, same
   version counts, same attempt item and media link counts per template,
   `verifyAuditChain` ok, a dry run shows no `refConflicts`, a learner's past
   attempts still open in the parent report.

6. **Rollback.** Before step 3, take a snapshot (`pg_dump` of the database
   or the provider's branch/snapshot). Inside the transaction any count
   mismatch rolls back. After commit, the reverse map (`new → old`) restores
   the names; nothing else changed. Visual revisions created in step 4 stay as
   drafts until reviewed, so they can be archived.

7. **Production** only after the snapshot run is checked and Samandar
   approves, in a maintenance window, with a fresh backup.

## Not done here

- No script that performs step 3 was written or run; only the read-only
  inventory and the import guard exist (`inventoryChapter`, `refConflicts`,
  `--allow-ref-changes`).
- No real database was inspected. Whether any of the 51 old refs exists
  outside a fresh QA database is unknown.
