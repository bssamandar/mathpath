# Contracts v4.1: compatibility and migration

v4.1 follows the independent QA of v4 (Codex). Every v4 chapter file, sidecar and `assets-index.json` that passed
`import-content --check` still passes. Schemas keep their names and versions (`schemaVersion: 1`, `handoffVersion: 1`
and `2`); `mathpath-capabilities.json` is `capabilitiesVersion: 5`.

## New, optional

| Where                      | Field                                                     | Meaning                                                                                                              |
| -------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `place_value`              | `view: "table" \| "expanded"`, `showClasses: boolean`     | A real place value table with an optional row of classes; default view as before (answer: expanded, otherwise table) |
| `data_chart`               | `showValueLabels: boolean`                                | Values written above bars or points (bar and line only; refused when it would write the answer)                      |
| `triangle_area`            | `showBaseLabel`, `showHeightLabel`                        | The two numbers, separately from the altitude line                                                                   |
| `geometry_constructor`     | `match`, `allowRotation`, `allowReflection`, `conditions` | Grading by congruence (default) or by stated conditions                                                              |
| `geometry_3d`              | `mode: "answer"`                                          | How many unit cubes (isometric view only)                                                                            |
| `unit_conversion` (volume) | units `cm3`, `dm3`, `m3`                                  | Exact volume conversions                                                                                             |
| import CLI                 | `--allow-ref-changes`                                     | Import even when stored question refs are dropped and new ones added                                                 |

## Behaviour changes (no file change needed, but check these exercises)

1. **`geometry_constructor` grading.** v4 accepted any figure of the same kind with the same area (QA F-44:
   `[[0,0],[4,0],[2,3]]` was accepted for `[[0,0],[4,0],[6,3]]`). It now accepts a copy of the given figure, moved,
   rotated or mirrored, in any vertex order. An exercise that meant "any triangle with base 4 and height 3" must say
   so with `match: "conditions"`, `conditions: { "base": 4, "height": 3 }`.
2. **`triangle_area` with `showAltitude: false`.** v4 still drew the height number next to the hidden altitude's foot,
   which told the learner where the altitude falls. It is now hidden too; add `showHeightLabel: true` to show it.
3. **`angle_explorer` and `angle_relationships` with `showMeasure: false`.** The measure is no longer written while
   exploring, nor read out by the screen reader.
4. **Learner payloads in answer mode.** `place_value`, `number_line`, `angle_explorer`, `protractor` and
   `liquid_volume` no longer send the answer field to the browser (they send digits by place, marker position, ray
   direction, level share). Content is unchanged; only the drawing input differs.
5. **Numbers.** Learners see `5 938 263`; typed answers with spaces, no-break or narrow no-break spaces are read.
6. **Re-import.** An unchanged file is a no-op. A file whose question refs differ from the stored ones for the same
   topic stops; see [../guides/content-ref-migration.md](../guides/content-ref-migration.md).

## Checked against the QA input

The reviewed chapter 1 and chapter 4 files (`01-natural-numbers`, `04-triangle-area`, both sidecars and the chapter 4
`assets-index.json`) pass `import-content --check` with v4.1 unchanged. Report:
`platform-qa-fix/importer-check.log` in the delivery ZIP.
