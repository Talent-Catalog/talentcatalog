/*
 * Copyright (c) 2026 Talent Catalog.
 *
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or any later version.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT
 * ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or
 * FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License
 * for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see https://www.gnu.org/licenses/.
 */

/**
 * Unit tests for comparing current staging results against the healthy baseline.
 * Checks that journeys are matched by ID and that faster, slower and unchanged
 * results produce the correct signed millisecond and percentage differences.
 * Covers missing, incomplete, invalid and zero baselines, as well as deployment
 * SHA validation, classification thresholds and the generated comparison JSON.
 * Uses mocked S3 operations to verify baseline reads and error handling.
 */

import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {compareAgainstBaseline, compareAndSaveResult} from './performance-comparison';
import {classifyChange, DEFAULT_THRESHOLDS, readClassificationThresholds} from './performance-classification';
import {BASELINE_KEY, SAMPLE_COUNT} from './performance-baseline';
import {BUCKET, JOURNEYS, REGION} from './performance-history';
import {buildPerformanceResult} from './performance-result';

const sha = 'a'.repeat(40);
const timestamp = '2026-12-17T07:00:00.000Z';

/** Creates a valid staging result with known durations for testing signed differences. */
function result(durations = [900, 1200, 1000, 0]) {
  return buildPerformanceResult({gitSha: sha, environment: 'staging', target: 'tbb'},
      [...JOURNEYS].map((id, i) => ({id, expectedRepetitions: 3, outcome: 'passed', payload: {
        id, expectedRepetitions: 3, runs: [1, 2, 3].map(repetition => ({
              repetition, durationMs: durations[i],
              apiTimings: [{method: 'GET', path: '/api/admin/job/{id}', status: 200, durationMs: 5}],
              httpFailures: [], incompleteApiTimings: [],
            })),
      }})), 'passed', timestamp);
}

/** Creates a ready baseline with reversed journey order to test matching by ID. */
function baseline() {
  return {
    schemaVersion: 1, environment: 'staging', target: 'tbb', status: 'READY',
    journeys: [...JOURNEYS].map(id => ({
      id, sampleCount: SAMPLE_COUNT, medianDurationMs: id === 'jobs' ? 800 : 1000, status: 'READY',
    })).reverse(),
    provisional: null,
  };
}

test('matches by journey ID and calculates signed differences, including faster and equal results', () => {
  const comparison = compareAgainstBaseline(result(), baseline());
  assert.equal(comparison.baselineStatus, 'READY');
  assert.equal(comparison.gitSha, sha);
  assert.equal(comparison.timestamp, timestamp);
  assert.equal(comparison.classificationMode, 'REPORTING_ONLY');
  assert.deepEqual(comparison.thresholds, DEFAULT_THRESHOLDS);
  assert.deepEqual(comparison.journeys.map(j => j.classification), ['PASS', 'WARNING', 'PASS', 'PASS']);
  assert.deepEqual(comparison.journeys.map(j => j.differenceMs), [-100, 400, 0, -1000]);
  assert.deepEqual(comparison.journeys.map(j => j.percentageDifference), [-10, 50, 0, -100]);
  assert.deepEqual(comparison.journeys[0], {
    id: 'candidate-search', baselineMs: 1000, currentMs: 900,
    differenceMs: -100, percentageDifference: -10, classification: 'PASS',
  });
});

test('missing and collecting baselines produce null differences, never provisional comparisons', () => {
  for (const value of [null, {...baseline(), status: 'COLLECTING BASELINE',
    provisional: baseline()}]) {
    const comparison = compareAgainstBaseline(result(), value);
    assert.equal(comparison.baselineStatus, 'COLLECTING BASELINE');
    assert.equal(comparison.journeys.length, JOURNEYS.size);
    assert.ok(comparison.journeys.every(j => j.baselineMs === null &&
        j.differenceMs === null && j.percentageDifference === null && j.classification === null));
  }
});

test('missing, duplicate, insufficient and invalid baseline journeys are not compared', () => {
  const healthy = baseline();
  const id = 'candidate-search';
  const entry = healthy.journeys.find(j => j.id === id)!;
  const other = healthy.journeys.filter(j => j.id !== id);
  for (const entries of [[], [entry, entry], [{...entry, sampleCount: 4}],
    [{...entry, status: 'PROVISIONAL'}], [{...entry, medianDurationMs: -1}],
    [{...entry, medianDurationMs: null}], [{...entry, medianDurationMs: Infinity}]]) {
    const comparison = compareAgainstBaseline(result(), {...healthy, journeys: [...other, ...entries]});
    assert.equal(comparison.journeys[0].baselineMs, null);
    assert.equal(comparison.journeys[0].differenceMs, null);
    assert.equal(comparison.journeys[0].percentageDifference, null);
    assert.equal(comparison.journeys[0].classification, null);
    assert.equal(comparison.journeys[1].differenceMs, 400);
    assert.equal(comparison.journeys[1].classification, 'WARNING');
  }
});

test('zero baseline allows a millisecond difference but not division by zero', () => {
  const healthy = baseline();
  healthy.journeys = healthy.journeys.map(j => ({...j, medianDurationMs: 0}));
  const comparison = compareAgainstBaseline(result(), healthy);
  assert.equal(comparison.journeys[0].baselineMs, 0);
  assert.equal(comparison.journeys[0].differenceMs, 900);
  assert.equal(comparison.journeys[0].percentageDifference, null);
  assert.equal(comparison.journeys[0].classification, null);
});

test('classifies the ticket examples and ignores large percentages on very short journeys', () => {
  const cases = [
    {baselineMs: 1000, currentMs: 950, expected: 'PASS'},
    {baselineMs: 1000, currentMs: 1020, expected: 'PASS'},
    {baselineMs: 1000, currentMs: 1300, expected: 'WARNING'},
    {baselineMs: 1000, currentMs: 1700, expected: 'REGRESSION'},
    {baselineMs: 20, currentMs: 30, expected: 'PASS'},
    {baselineMs: 10000, currentMs: 10700, expected: 'PASS'},
    {baselineMs: 1000, currentMs: 1000, expected: 'PASS'},
    {baselineMs: 1000, currentMs: 0, expected: 'PASS'},
  ];
  for (const {baselineMs, currentMs, expected} of cases) {
    const healthy = baseline();
    healthy.journeys = healthy.journeys.map(j => ({...j, medianDurationMs: baselineMs}));
    const comparison = compareAgainstBaseline(result([currentMs, 1200, 1000, 0]), healthy);
    assert.equal(comparison.journeys[0].classification, expected,
        `${baselineMs} ms -> ${currentMs} ms`);
  }
});

test('requires both limits to be strictly exceeded; regression takes precedence', () => {
  for (const [differenceMs, percentage, expected] of [
    [600, 25, 'WARNING'],   // Exactly the regression percentage.
    [500, 70, 'WARNING'],   // Exactly the regression milliseconds.
    [501, 25.01, 'REGRESSION'],
    [101, 10, 'PASS'],      // Exactly the warning percentage.
    [100, 20, 'PASS'],      // Exactly the warning milliseconds.
    [101, 10.01, 'WARNING'],
    [700, 5, 'PASS'],       // Absolute change alone is not enough.
    [-700, -70, 'PASS'],    // Improvements never warn or regress.
  ] as const) {
    assert.equal(classifyChange(differenceMs, percentage, DEFAULT_THRESHOLDS), expected);
  }
});

test('does not classify missing or non-finite differences', () => {
  for (const [differenceMs, percentage] of [
    [null, 50], [500, null], [null, null], [Infinity, 50], [500, NaN],
  ]) {
    assert.equal(classifyChange(differenceMs, percentage, DEFAULT_THRESHOLDS), null);
  }
  const current = result();
  current.journeys[0].medianDurationMs = null;
  assert.equal(compareAgainstBaseline(current, baseline()).journeys[0].classification, null);
});

test('loads defaults and applies configurable thresholds to the comparison', () => {
  assert.deepEqual(readClassificationThresholds({}), DEFAULT_THRESHOLDS);
  assert.deepEqual(readClassificationThresholds({PLAYWRIGHT_PERF_WARNING_MS: '',
    PLAYWRIGHT_PERF_REGRESSION_PERCENT: '  '}), DEFAULT_THRESHOLDS);
  assert.deepEqual(readClassificationThresholds({PLAYWRIGHT_PERF_WARNING_MS: '150'}),
      {...DEFAULT_THRESHOLDS, warning: {percentage: 10, milliseconds: 150}});

  const thresholds = readClassificationThresholds({
    PLAYWRIGHT_PERF_WARNING_PERCENT: '5.5',
    PLAYWRIGHT_PERF_WARNING_MS: '50',
    PLAYWRIGHT_PERF_REGRESSION_PERCENT: '20',
    PLAYWRIGHT_PERF_REGRESSION_MS: '200',
  });
  assert.deepEqual(thresholds, {
    warning: {percentage: 5.5, milliseconds: 50},
    regression: {percentage: 20, milliseconds: 200},
  });
  const comparison = compareAgainstBaseline(result(), baseline(), thresholds);
  assert.deepEqual(comparison.thresholds, thresholds);
  assert.equal(comparison.journeys[1].classification, 'REGRESSION');
});

test('rejects negative, non-finite, non-numeric and inverted configuration', () => {
  for (const name of ['PLAYWRIGHT_PERF_WARNING_PERCENT', 'PLAYWRIGHT_PERF_WARNING_MS',
    'PLAYWRIGHT_PERF_REGRESSION_PERCENT', 'PLAYWRIGHT_PERF_REGRESSION_MS']) {
    for (const value of ['-1', 'NaN', 'Infinity', 'invalid']) {
      assert.throws(() => readClassificationThresholds({[name]: value}),
          /Invalid performance classification threshold/);
    }
  }
  assert.throws(() => readClassificationThresholds({PLAYWRIGHT_PERF_WARNING_PERCENT: '26'}),
      /Regression thresholds must be greater than or equal to warning thresholds/);
  assert.throws(() => readClassificationThresholds({PLAYWRIGHT_PERF_REGRESSION_MS: '99'}),
      /Regression thresholds must be greater than or equal to warning thresholds/);
});

test('rejects a baseline from a different environment, target or schema', () => {
  for (const patch of [{environment: 'production'}, {target: 'grn'}, {schemaVersion: 2},
    {status: 'PROVISIONAL'}, {journeys: null}]) {
    assert.throws(() => compareAgainstBaseline(result(), {...baseline(), ...patch}),
        /Invalid staging performance baseline/);
  }
});

/** Creates temporary input and output paths for comparison tests and cleans them up. */
function withFiles(check: (input: string, output: string) => void) {
  const directory = mkdtempSync(join(tmpdir(), 'tc-performance-comparison-test-'));
  try {
    const input = join(directory, 'result.json');
    writeFileSync(input, JSON.stringify(result()));
    check(input, join(directory, 'comparison.json'));
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
}

test('reads only the current S3 baseline and saves sanitized comparison JSON', () => {
  withFiles((input, output) => {
    const operations: string[] = [];
    const thresholds = readClassificationThresholds({PLAYWRIGHT_PERF_REGRESSION_MS: '300'});
    const comparison = compareAndSaveResult(input, output, sha, args => {
      assert.equal(args[0], 's3api');
      assert.equal(args[args.indexOf('--bucket') + 1], BUCKET);
      assert.equal(args[args.indexOf('--region') + 1], REGION);
      operations.push(args[1]);
      if (args[1] === 'list-objects-v2') {
        assert.equal(args[args.indexOf('--prefix') + 1], BASELINE_KEY);
        return JSON.stringify([BASELINE_KEY]);
      }
      assert.equal(args[1], 'get-object');
      assert.equal(args[args.indexOf('--key') + 1], BASELINE_KEY);
      writeFileSync(args[args.length - 1], JSON.stringify(baseline()));
      return '{}';
    }, thresholds);
    assert.equal(comparison.classificationMode, 'REPORTING_ONLY');
    assert.equal(comparison.journeys[1].classification, 'REGRESSION');
    assert.deepEqual(comparison.thresholds, thresholds);
    assert.deepEqual(operations, ['list-objects-v2', 'get-object']);
    assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), comparison);
    assert.deepEqual(JSON.parse(readFileSync(input, 'utf8')), result());
  });
});

test('absent S3 baseline is collecting rather than an error', () => {
  withFiles((input, output) => {
    const comparison = compareAndSaveResult(input, output, sha, args => {
      assert.equal(args[1], 'list-objects-v2');
      return 'null';
    });
    assert.equal(comparison.baselineStatus, 'COLLECTING BASELINE');
    assert.ok(comparison.journeys.every(j => j.classification === null));
    assert.ok(existsSync(output));
  });
});

test('AWS listing and download failures propagate and do not create a comparison', () => {
  for (const failure of ['list-objects-v2', 'get-object']) {
    withFiles((input, output) => {
      assert.throws(() => compareAndSaveResult(input, output, sha, args => {
        if (args[1] === failure) throw new Error('S3 unavailable');
        return JSON.stringify([BASELINE_KEY]);
      }), /S3 unavailable/);
      assert.ok(!existsSync(output));
    });
  }
});

test('rejects a result for an unverified deployment before contacting AWS', () => {
  withFiles((input, output) => {
    assert.throws(() => compareAndSaveResult(input, output, 'b'.repeat(40),
        () => assert.fail('Unexpected AWS request')));
    assert.ok(!existsSync(output));
  });
});
