# Contracts for content authors

Generated from the code by `node apps/api/dist/cli/export-contracts.js` (after `pnpm --filter @mathpath/api build`).
`apps/api/src/content/contracts.test.ts` fails when these files differ from what the code generates, and runs the real
importer checks on every file in `examples/`.

| File                              | What it is                                                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `chapter-v1.schema.json`          | JSON Schema (2020-12) of the chapter file, `schemaVersion: 1`                                         |
| `visual-sidecar-v1.schema.json`   | Sidecar, `handoffVersion: 1` (19 components)                                                          |
| `visual-sidecar-v2.schema.json`   | Sidecar, `handoffVersion: 2` (26 components, bindings, variables, constraints, responseSpec, explore) |
| `assets-index.schema.json`        | `assets-index.json` for pictures and videos                                                           |
| `mathpath-capabilities.json`      | Every component: status, modes, bindable paths, response types, known limits, test evidence           |
| `grade-5-manifest.json`           | 13 chapters, 65 topics (from `source/grade-5-topic-manifest.json`, checked)                           |
| `coverage-matrix.json`            | Components per topic, with gaps                                                                       |
| `content-generation-prompt-v4.md` | The prompt for the content AI                                                                         |
| `examples/components/`            | One sample per component (checked with `_components-demo.json`)                                       |
| `examples/chapters/`              | Chapters 1, 4, 5 and 11 with their sidecars (format 2 syntax)                                         |

A schema checks shape only. Meaning (answers recomputed from the picture, 20 generated draws, links to topics and
questions) is checked by `import-content --check`.
