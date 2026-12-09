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

### Contract v4.1

New optional fields and the few behaviour changes since v4 are listed in
[../contracts/COMPATIBILITY.md](../contracts/COMPATIBILITY.md).

### Importing the same file again

Re-importing a file is safe and, when nothing changed, a no-op: questions
and visual assets are matched by their refs, and a lesson draft that already
holds exactly the file's lesson is not rewritten (reported as `unchanged`,
no audit entry). A changed lesson is saved once, with its audit entry.

When a topic already has question refs that the file no longer lists **and**
the file adds new ones, the import stops for that chapter, because old and new
copies would coexist in the pool. The dry run lists them (`refInventory`,
`likelyRenames`). Rename them first ([content-ref-migration.md](content-ref-migration.md)),
or pass `--allow-ref-changes` when the new questions really are additional.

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

## Handoff format 2: a picture that follows the question's numbers

Set `"handoffVersion": 2` and give a `question_visual` a `bindings` list. The
question generator picks `a`, `b`, `d` once; the picture is built from those
same values, so the drawing, the stem and the answer key never disagree.
Example: [examples/bound-question.visual.json](examples/bound-question.visual.json).

- A binding is `{ "path": "/parts", "expr": "d" }`. `path` is one scalar place
  of the component's config (the allowed places per component are in
  `BINDABLE`, `apps/api/src/content/visual/bindings.ts`; `step_solver`,
  `drag_drop`, `matching_pairs`, `geometry_3d` and `geometry_constructor` have
  none). `expr` uses the same exact evaluator as question templates: numbers,
  the question's variables, `+ - * / ^`, and its function list. There is no `eval`,
  no `sqrt`, no trigonometry.
- `config` holds valid starting values. A binding replaces them only when a
  question is generated.
- The check generates 20 questions from the template (seeds `v2-0` to `v2-19`)
  and builds the picture for each; any failure is an error that names the
  generated numbers (`BINDING_INSTANCE_INVALID`). Other errors: `BINDING_PATH`,
  `BINDING_DUPLICATE`, `BINDING_EXPR`, `BINDING_UNKNOWN_VARIABLE`,
  `BINDINGS_NOT_ALLOWED` (only a `question_visual` may have bindings).
- A `question_visual` on a question that changes its numbers still needs
  bindings (`FIXED_VISUAL_ON_DYNAMIC_QUESTION`); a fixed picture is only for a
  question that never changes.
- At run time the picture is built again from the numbers stored with that
  learner's question and checked with the same rules. If that fails the
  question is shown without the picture; a wrong picture is never shown.
- Format 1 files and their content hashes are unchanged.

## Seven more components (handoff format 2 only)

`data_chart`, `coordinate_plot`, `angle_relationships`, `polygon_angles`,
`unit_conversion`, `rate_table`, `liquid_volume` need `"handoffVersion": 2`
(a format 1 file that names one is refused: `COMPONENT_NEEDS_V2`). Every one
can be an `answer` exercise; the answer is recomputed with exact arithmetic
and must match `expectedAnswer` (or `responseSpec` when generated).
Example with all seven: [examples/extra-components.visual.json](examples/extra-components.visual.json).

| Component             | Config                                                                                                                                                              | Answer                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `data_chart`          | `chart` bar/line/pictogram, `categories` [{label, value}] (2-12), `iconValue` (pictogram), `ask` {type: value/total/max/min/range/mean/difference, category, other} | what `ask` says (no unit)                                         |
| `coordinate_plot`     | window `xMin xMax yMin yMax`, `showGrid`, `connect`, `points` [{label, x, y}], `ask` {type: x/y/distance_x/distance_y, point, other}                                | a coordinate or a distance                                        |
| `angle_relationships` | `relation` complementary/supplementary/vertical_opposite/vertical_adjacent, `angle`, `showMeasure`                                                                  | the other angle, unit `degree`                                    |
| `polygon_angles`      | `kind` missing/regular/sum, `sides` 3-8, `knownAngles` (sides - 1 values, kind missing)                                                                             | missing angle, one angle, or the sum; unit `degree`               |
| `unit_conversion`     | `quantity` length/mass/volume/time, `from`, `to`, `value`                                                                                                           | value in `to`; unit = `to` (mm cm dm m km, g kg t, ml l, s min h) |
| `rate_table`          | `quantityLabel`, `totalLabel` (bilingual), `rows` [{quantity, total or null}] (2-6; exactly one null in an answer exercise, rows proportional)                      | the empty total                                                   |
| `liquid_volume`       | `shape` cylinder/beaker, `capacity`, `filled`, `unit` ml/l, `ticks` (level on a tick)                                                                               | the level, unit = `unit`                                          |

`ask` is only for `answer` mode (`ASK_REQUIRED`, `ASK_ONLY_ANSWER`). Bindable
places are listed in `BINDABLE` (`bindings.ts`). Note for `liquid_volume`: the
level is drawn from `filled`, so a learner who reads the network payload can see
it; that is what reading a scale means. The other six compute the answer from
what is drawn and never send it.

### A generated exercise (`topic_activity`)

A `topic_activity` may draw its own numbers per learner. Give it `variables`
and `constraints` (same grammar as question templates), optional `bindings`,
and, for `mode: "answer"`, a `responseSpec` instead of `expectedAnswer`.
Example: [examples/generated-triangle.visual.json](examples/generated-triangle.visual.json).

- `responseSpec` is `{ "type": "numeric", "expr": "b * h / 2", "unit": "cm2" }`
  or `{ "type": "fraction", "expr": "...", "requireSimplified": true }`.
  Optional: `decimals`, `accept` (extra accepted forms). Only the numeric
  answer components (the same 12 as format 1) can use it.
- Give `responseSpec` or `expectedAnswer`, never both (`ANSWER_SOURCE`).
  Other placement errors: `GENERATOR_NOT_ALLOWED`, `BINDINGS_NEED_GENERATOR`,
  `RESPONSE_SPEC_NEEDS_GENERATOR`, `RESPONSE_SPEC_ONLY_ANSWER`,
  `ANSWER_COMPONENT`, `ANSWER_PLACEMENT`.
- The check draws 20 instances. For each it builds the picture and compares the
  answer the picture implies with the `responseSpec` answer:
  `BINDING_ANSWER_MISMATCH`, `UNIT_MISMATCH`, `BINDING_INSTANCE_INVALID`,
  `GENERATOR` (e.g. constraints that no draw can meet). Warning
  `ANSWER_NOT_CROSS_CHECKED` means the component has no such cross-check.
- On the server each learner gets an instance (stored seed and numbers). The
  learner sees the prompt and picture, never the answer; attempts must carry the
  `instanceId` and are graded by regenerating the answer from the stored seed.
  "Another task" draws a new instance (counted against `interactive.maxTriesPerDay`).

### More ways to answer (`responseSpec`)

`responseSpec` is a typed object. All types work for the 26 components unless noted.

| `type`                  | Needs                                                    | Learner does               | Graded                            |
| ----------------------- | -------------------------------------------------------- | -------------------------- | --------------------------------- |
| `numeric`, `fraction`   | `variables`; `expr`                                      | types a number or fraction | from the drawn numbers            |
| `single_choice`         | `options` [{id, text, `correct` or `correctWhen`}] (2-6) | picks one                  | exactly one option right per draw |
| `multiple_choice`       | `options` (2-8)                                          | ticks several              | the right set exactly             |
| `ordering`              | `items` [{id, text}] in the right order (2-8)            | orders them                | same order                        |
| `matching`              | component `matching_pairs` (mode `explore`)              | pairs texts                | from its config                   |
| `drag_drop`             | component `drag_drop` (mode `explore`)                   | sorts items                | from its config                   |
| `geometry_construction` | component `geometry_constructor` (mode `explore`)        | builds a figure            | shape rules and area              |

- Choice, several choices and ordering are hosted by a picture component with
  mode `"answer"` (any component except the three keyed ones). Options are
  shuffled per learner; the key stays on the server. `correctWhen` is a yes/no
  expression of the drawn numbers (`a < 90`); it needs `variables`. Without
  `variables`, give each option `correct: true|false`. Codes: `CHOICE_INVALID`,
  `RESPONSE_SPEC_HOST`, `RESPONSE_SPEC_COMPONENT`.
- Text may contain `{expr}` placeholders (for example `{a * 2}`) filled from the
  drawn numbers, in the prompt, options, items and in matching or sorting texts.
- `matching`, `drag_drop` and `geometry_construction` may also have `variables`;
  a figure follows numbers with `bindings` (`/points/i/0`, `/points/i/1`, `/tolerance`).

### Sliders: parametric explore

A `topic_activity` with mode `explore` may have `explore` instead of `variables`:

```json
"explore": {
  "parameters": [
    { "name": "b", "label": { "uz-Latn": "Asos", "ru": "Основание" },
      "min": 3, "max": 12, "step": 1, "initial": 6, "unit": "cm" }
  ],
  "readouts": [
    { "label": { "uz-Latn": "Yuza", "ru": "Площадь" }, "expr": "b * 6 / 2", "unit": "cm2", "decimals": 1 }
  ]
},
"bindings": [ { "path": "/base", "expr": "b" } ]
```

The learner moves a slider; the server rebuilds the picture through the same
`bindings` and returns the read-outs (`POST /activities/{id}/explore`), so there
is one source of numbers and one evaluator. The import tries the corners, the
middle and the start of every slider: a position that cannot be drawn is
`EXPLORE_POSITION_INVALID`. Other codes: `EXPLORE_NEEDS_BINDINGS`,
`EXPLORE_MODE`, `EXPLORE_WITH_GENERATOR`, `EXPLORE_ONLY_ACTIVITY`. A slider has
at most 200 positions; `step` must divide `max - min`.

Not checked: whether the picture shows the quantity the question asks about
(for example the shaded part is the answer). The check proves the picture is
valid for every sampled question, not that it is the right picture.

**Learners:** exercises (`topic_activity`) and question pictures are shown only
when `interactive.enabled` is `true` in `config/content.yaml`. See
`docs/interactive-upgrade.md` for what is done and what is not (Studio screens
for visuals, parametric `topic_activity` with `responseSpec`, safe image upload).

## Media: pictures and videos (`assets-index.json`)

Files (SVG, PNG, JPEG, WebP, MP4) travel with the chapter in one folder, listed
by `assets-index.json` (`docs/guides/examples/media/` is a working sample):

```
node dist/cli/import-content.js --check chapter.json --media assets/assets-index.json
node dist/cli/import-content.js --dry-run --actor <phone> chapter.json --media assets/assets-index.json
node dist/cli/import-content.js --actor <phone> chapter.json --media assets/assets-index.json
```

Every file lists `assetRef` (unique slug), `fileName` (plain name next to the
index), `contentType`, `sizeBytes`, `sha256`, `alt` in **both** languages and
`links` to a `topic` (`topicSlug`), a `question` (`questionRef` = the question's
`externalRef`) or a `video_scene` (`videoAssetRef`, `sceneStartSecond`; the video
must be in the same index; videos link to topics only).

The check opens every file: wrong size or hash, a type that does not match the
file's own bytes, an image over the side limit (`media.maxImageSide`), a missing
file. **Nothing is executed.** An SVG is rebuilt from an allow-list (shapes,
text, gradients; no script, `foreignObject`, event handler, external reference,
`style`, DOCTYPE/ENTITY); what was dropped is a `SVG_CLEANED` warning and only the
rebuilt SVG is stored. An SVG that cannot be made safe is `SVG_REJECTED`.

Import is repeatable. Same `assetRef` and same bytes: nothing changes (missing
links are added). Same `assetRef`, other bytes: `MEDIA_CONFLICT`; use a new
`assetRef` for a changed file. Pictures become `ready`; an MP4 becomes `uploaded`
and the worker transcodes it as for a Studio upload. Without a chapter file the
links are not verified (`REFERENCES_NOT_CHECKED`). A real import needs the S3
settings of the API (`S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`).

Learners get a topic's pictures from `GET /topics/{id}/media` (alt text in their
language, short-lived URL). Studio can link by hand: `POST /studio/media/{id}/links`.
