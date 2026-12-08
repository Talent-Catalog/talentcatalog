# Standard staging performance result (v1)

This contract describes measurement execution, not whether a release is healthy
or fast. The machine-readable contract is
[performance-result.schema.json](performance-result.schema.json). The exporter
constructs and validates that shape with a dependency-free TypeScript runtime builder.
The TypeScript compiler and tsx are development-only tools; Node 20 or newer
is supported.

## Run against TBB staging

From `performance-tests/playwright`, configure the existing test account and
journey fixtures (see [Jobs](../playwright/JOBS-PERFORMANCE.md) and
[Candidate Details and Saved Search](../playwright/CANDIDATE-DETAILS-SAVED-SEARCH-PERFORMANCE.md)).
All four journeys use this contract. Set the full SHA of the expected deployed commit, not the
local checkout SHA. Verify it against staging before exporting:

```bash
export PLAYWRIGHT_PERF_GIT_SHA=YOUR_EXPECTED_DEPLOYMENT_SHA
export PLAYWRIGHT_PERF_ENVIRONMENT=staging
export PLAYWRIGHT_PERF_TARGET=tbb
EXPECTED_SHA="$PLAYWRIGHT_PERF_GIT_SHA" bash ../../.github/scripts/verify-staging-sha.sh &&
  npm run perf:test:result
```

Replace the placeholder with the real 40-character deployment SHA. Run while
that deployment remains stable. The exporter validates metadata syntax and the
TBB target, but does not query or lock staging; the caller is responsible for
verifying the deployment. Verify the same SHA after the run before consuming
the result. Discard the output if either SHA verification fails. Do not run
multiple performance commands concurrently in the same checkout.

Existing exploratory commands do not require the new metadata. Use
`npm run perf:test:result -- --grep "Candidate Search performance journey"`
for a selected journey, or omit the filter for the full suite. The full suite
requires the existing Jobs, Candidate Details and Saved Search fixture variables:
`PLAYWRIGHT_PERF_JOB_ID`, `PLAYWRIGHT_PERF_JOB_KEYWORD`,
`PLAYWRIGHT_PERF_CANDIDATE_NUMBER`, and `PLAYWRIGHT_PERF_SAVED_SEARCH_ID`.

Output: `performance-tests/playwright/test-results/performance-result.json`.
Existing individual journey JSON and HTML reports are unchanged. The result
represents only selected journeys; it is not proof that every critical journey
was run. Read the command exit status and JSON status together. An interrupted
process or invalid metadata may not produce a canonical file. Use only the
result from the invocation being investigated. Use the default output directory.

## Contract

- `schemaVersion`: integer 1. Consumers must reject unsupported versions.
- `gitSha`: full verified deployment SHA supplied by the caller.
- `timestamp`: UTC ISO-8601 time at report assembly, including milliseconds.
- `environment`, `target`: `staging`, `tbb` for the initial rollout.
- `status`: `SUCCESS` (all selected journeys completed successfully), `FAILED`
  (a test or prerequisite failed), or `INCOMPLETE` (missing, skipped or
  interrupted measurements).
- `journeys`: array with unique stable `id`, declared `expectedRepetitions`,
  execution `status`, optional diagnostic `issue`, individual `runs`, and
  `medianDurationMs`. The median is null unless all declared repetitions have
  numeric durations. Failed tests may retain a completed median for diagnosis.
- Each repetition records non-negative millisecond timings, HTTP/network
  failures, and incomplete API timings. Unknown path segments are replaced with
  `{id}`; query strings, request/response bodies, fixture metadata and raw
  network errors are not part of the canonical result. The existing diagnostic
  attachments are not intended for long-term storage.
- The runtime builder additionally enforces cross-field invariants (unique IDs,
  ordered repetitions, expected count and recomputed median). JSON Schema
  documents the structure; shape alone does not establish successful execution.

`SUCCESS` is **not** `PASS`, and does not authorize adding the result to the
healthy baseline. Storage, baseline eligibility, regression classification,
Gatling conversion and release decisions belong to future tickets.

### Illustrative JSON example

This is synthetic data for one selected journey, not a real staging result.
The full suite produces four journey objects using the same shape.

```json
{
  "schemaVersion": 1,
  "gitSha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "timestamp": "2026-11-25T15:00:00.000Z",
  "environment": "staging",
  "target": "tbb",
  "status": "SUCCESS",
  "journeys": [
    {
      "id": "candidate-search",
      "expectedRepetitions": 3,
      "medianDurationMs": 200,
      "runs": [
        {
          "repetition": 1,
          "durationMs": 190,
          "apiTimings": [
            {
              "method": "POST",
              "path": "/api/admin/candidate/search-paged",
              "status": 200,
              "durationMs": 140
            }
          ],
          "httpFailures": [],
          "incompleteApiTimings": []
        },
        {
          "repetition": 2,
          "durationMs": 210,
          "apiTimings": [
            {
              "method": "POST",
              "path": "/api/admin/candidate/search-paged",
              "status": 200,
              "durationMs": 160
            }
          ],
          "httpFailures": [],
          "incompleteApiTimings": []
        },
        {
          "repetition": 3,
          "durationMs": 200,
          "apiTimings": [
            {
              "method": "POST",
              "path": "/api/admin/candidate/search-paged",
              "status": 200,
              "durationMs": 150
            }
          ],
          "httpFailures": [],
          "incompleteApiTimings": []
        }
      ],
      "status": "SUCCESS"
    }
  ]
}
```

## Add another journey

Use the shared `MeasuredRun` type, declare
`annotation: performanceJourney(id, expectedRepetitions)` on the test, and call
`attachJourneyResult(testInfo, id, expectedRepetitions, runs)` from its final
export block. The reporter collects the same attachment format for every
selected Chromium journey. A selected test without an annotation fails the
export rather than being silently omitted. Warm-up and infrastructure checks
are not included. Extend the static API segment allowlist when adding new
known endpoint routes; do not include dynamic identifiers.

## Verify the contract

```bash
npm run perf:result:check
npm run perf:smoke
npm run perf:list
```

The first command runs strict TypeScript checking and the two Playwright
contract specs in `tests/infrastructure/` (with `--no-deps`). `perf:smoke`
also runs these specs with the other infrastructure tests. The contract
specs use neither browser fixtures nor staging credentials. Reporter tests
exercise the lifecycle using simulated Playwright results, test-scoped
environment variables and temporary files. `npm run perf:result:typecheck`
runs type checking alone. Run the dedicated staging command to verify the
actual Playwright integration. This change does not alter CI deployment triggers,
create S3 resources, persist history or compare a baseline.
