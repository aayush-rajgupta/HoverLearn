# Evaluating HoverLearn

[The 66 fixtures](cases.json) are synthetic. Each includes a document, target, expected local classification, essential behavior, preferred example shape and misconception to catch. The target is the **last** occurrence of that word. Each fixture is independent.

## Automated checks

Run `npm test`. The fixture suite checks extraction, prompt data, the serialized budget, local classification and relevant imports. Separate simulated responses exercise Markdown, example validation, single-request generation, cache hits, cancellation and errors. These tests cannot measure the quality of live provider answers.

## Optional live review

1. In a trusted scratch window, deliberately authorize the chosen provider. Use synthetic fixtures only. Live calls count against provider usage. Keep the default rate limit and pace the review accordingly.
2. Set concise detail and open one fixture at a time in the indicated language. Use JavaScript React for `javascriptreact`. Copy only `source` into the editor. Do not run it. Hover the target once. Check Diagnostics for a fresh response before scoring.
3. Record the build, model, case number and one point for each criterion below. Record unavailable responses separately. Score fallback responses as failures. Compare runs using the same cases and report coverage alongside scores.

| Criterion   | What earns a point                                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Context     | Identifies this use of the symbol or explains the specific uncertainty.                                                          |
| Correctness | Covers the expected behavior and avoids the listed misconception.                                                                |
| Clarity     | Uses one or two natural sentences without filler, repetition or unexplained jargon.                                              |
| Example     | Shows the effect with the requested format or an equally clear alternative. For `omit`, leaves it out. Prefer one to five lines. |

Treat an incorrect explanation or example as a failed case regardless of total points. A masked literal may hide information. Reward a qualified explanation over invented specifics. Do not submit a second generation just to obtain an example.

Useful checks include [Express middleware control flow](https://expressjs.com/en/guide/using-middleware/), [Mongoose string setters](<https://mongoosejs.com/docs/api/schemastring.html#SchemaString.prototype.trim()>), [timestamps](https://mongoosejs.com/docs/timestamps.html) and [population](https://mongoosejs.com/docs/populate.html).

## Offline scoring

Use one JSON file per build, model and run type. Record the one-based fixture ID, binary scores and total latency from Diagnostics. Run `node evaluation/score.mjs /path/to/reviews.json`. Keep missing cases out and report the coverage gap. The tool rejects duplicate IDs, tallies each dimension and counts only four-point answers as passing. This example shows the format using invented scores.

```json
[{ "id": 1, "context": 1, "correctness": 1, "clarity": 1, "example": 0, "ms": 300 }]
```

The local runner keeps human judgments independent of any paid judge or provider credentials. Promptfoo would be useful for a separately authorized multi-model batch, but offers little for manual checks through the VS Code permission flow. Never mix simulated answers into a live run.
