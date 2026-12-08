# Importing content from a textbook

Another AI writes one JSON file per chapter from a textbook, following
[content-prompt.md](content-prompt.md) (in Uzbek, to hand to that AI). This
guide covers what happens after: checking the files and loading them.

An example that the tests keep valid: [examples/sample-chapter.json](examples/sample-chapter.json).

## What gets created

| In the file                                      | In MathPath                                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `track`, `course`, `chapter`                     | Reused when the slug exists, else created as drafts (a track is visible at once but stays hidden until a course is published). |
| topic `title`, `summary`, `steps`, `explanation` | A draft topic version. `explanation` becomes a `text` step placed after the video (or first).                                  |
| `video` step with `mediaId: null`                | Dropped on import. Upload the video in Studio and add the video step there. The topic is reported under "need a video".        |
| `questions`                                      | Question template drafts, matched by `externalRef` so a second run adds nothing.                                               |
| `videoScript`, `notes`, `role`                   | Not stored. They stay in the JSON for whoever records the video.                                                               |

Nothing is visible to learners after an import. A lesson cannot be submitted
until its video exists, so lessons are always reviewed and published in Studio.
Question templates can be published in bulk with `--publish-questions`; that
approves them as the admin who runs the import (a self-review, audited, allowed
while `adminSelfReview` is on in `config/content.yaml`).

Re-importing is safe: an existing topic whose newest version is still a draft is
overwritten, one that already has a published or in-review version is skipped
with a message, and existing `externalRef`s are skipped.

## 1. Check the files (no database)

```bash
pnpm --filter @mathpath/api build
node apps/api/dist/cli/import-content.js --check chapter-01.json chapter-02.json
```

The check validates the structure, then generates 20 items from every question
template and reports each template that fails, with the field. Send the problems
back to the AI that wrote the file.

## 2. Load them on a server

Put the files in a folder on the server, for example `/opt/mathpath/content`,
and run (the actor is an active admin's phone number; the command is a one-off
task and is never started by `up`):

```bash
cd /opt/mathpath
CONTENT_DIR=/opt/mathpath/content infra/compose.sh run --rm import-content \
  --actor +998901234567 /content/chapter-01.json
# add --publish-questions to publish the question templates as well
```

On the staging database the same command works with `DATABASE_URL` set. The
repository is public: never paste output that contains data from a real
database into issues or CI logs. The report holds only slugs and counts.

## 3. Finish in Studio

1. Upload each video and add it as the first step of its topic (Studio, topic editor).
2. Read the lesson and its questions, then submit, review and publish the topic
   version. Publish the course and chapter, and set which topics are free.
3. Check the learner screens in the web app.

## Limits worth knowing

- Interactive `activity` steps are stored but the learner screen still shows
  "coming soon" for them, so the prompt asks for few of them.
- Only `numeric`, `single_choice` and `multiple_choice` questions exist.
- The importer adds content; it does not delete or rename. Fix mistakes in Studio.

## Visual sidecars (`.visual.json`, handoff format 1)

Interactive exercises and pictures go in a second file next to the chapter
file: `NN-chapter.visual.json`. Its format (`handoffVersion: 1`) is described
for authors in [content-prompt-v3.md](content-prompt-v3.md); the code is in
`apps/api/src/content/visual/`. Examples:
[examples/triangle-area.visual.json](examples/triangle-area.visual.json) and
[examples/all-components.visual.json](examples/all-components.visual.json)
(one asset for each of the 19 components).

```bash
# 1. No database. Chapter + sidecar: topics, questions and video scenes are checked too.
node apps/api/dist/cli/import-content.js --check 04-triangle-area.json --visual 04-triangle-area.visual.json
# Sidecar alone also works, but then links are NOT checked and the output says so.
node apps/api/dist/cli/import-content.js --check --visual 04-triangle-area.visual.json

# 2. Reads the database, writes nothing: what would each asset do?
node apps/api/dist/cli/import-content.js --dry-run --actor +998901234567 04-triangle-area.json --visual 04-triangle-area.visual.json

# 3. Import as drafts. Add --report result.json for a machine-readable report.
node apps/api/dist/cli/import-content.js --actor +998901234567 04-triangle-area.json --visual 04-triangle-area.visual.json --report result.json
```

What the importer does with an asset (matched by `externalRef` inside the course):

| Situation                                               | Result                                                                                              |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| New                                                     | `create`: asset and revision 1 as a draft                                                           |
| Same content as the newest revision                     | `noop`                                                                                              |
| Newest revision is a draft                              | `update_draft`: the draft is replaced                                                               |
| Newest revision is published or archived                | `new_revision`: a new draft; the published one is never touched (the database refuses to change it) |
| Newest revision is in review or approved                | `conflict`: nothing is written, finish or withdraw the review first                                 |
| Topic or course missing, asset belongs to another topic | `blocked`                                                                                           |

All visuals of a chapter are written in one transaction, after the chapter
file; a plan with any error stops the whole run before the first write.
Nothing is deleted when an asset disappears from a later file. Every error names
the file, a JSON Pointer, the `externalRef`, a code and the reason; the exit
code is 1 when any error is found.

Expected answers are recomputed from the config with exact arithmetic
(areas, volumes, fractions, percentages, averages, expressions); a file whose
`expectedAnswer` disagrees is rejected (`ANSWER_MISMATCH`).

**Not yet done** (see `docs/interactive-upgrade.md` for the plan): showing the
exercises to learners and grading them on the server, Studio screens for
visuals, handoff format 2, safe image upload. Until then imported visuals are
stored and checked, but learners do not see them.
