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
 * Unit tests for validating and storing staging performance history.
 * Checks that only complete, sanitized results for the verified deployment SHA
 * are eligible for storage. Failed journeys, missing repetitions, API errors
 * and unsafe or unexpected data must be rejected before contacting S3.
 * Verifies that provisional history uses an immutable object key and that
 * conditional upload failures are reported without overwriting existing results.
 */

import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {buildPerformanceResult} from './performance-result';
import type {PerformanceResult} from './performance-result';
import {saveHistoryCandidate, validateHistoryCandidate} from './performance-history';

const sha = 'a'.repeat(40);
const timestamp = '2026-12-03T09:30:00.123Z';
const ids = ['candidate-search', 'jobs', 'candidate-details', 'saved-search'];

/** Creates a valid complete staging result for testing history eligibility. */
function result(): PerformanceResult {
  return buildPerformanceResult({gitSha: sha, environment: 'staging', target: 'tbb'},
      ids.map(id => ({id, expectedRepetitions: 3, outcome: 'passed', payload: {
        id, expectedRepetitions: 3, runs: [30, 10, 20].map((durationMs, i) => ({
          repetition: i + 1, durationMs,
          apiTimings: [{method: 'GET', path: '/api/admin/job/{id}', status: 200, durationMs: 5}],
          httpFailures: [], incompleteApiTimings: [],
        })),
      }})), 'passed', timestamp);
}

test('accepts a full canonical result for the verified SHA', () => {
  const candidate = result();
  assert.deepEqual(validateHistoryCandidate(candidate, sha), candidate);
});

test('rejects failed, incomplete, unrelated and unsupported results', () => {
  for (const patch of [{status: 'FAILED'}, {status: 'INCOMPLETE'}, {target: 'grn'},
    {environment: 'production'}, {schemaVersion: 2}, {gitSha: 'b'.repeat(40)},
    {timestamp: '2026-02-30T00:00:00.000Z'}]) {
    assert.throws(() => validateHistoryCandidate({...result(), ...patch}, sha));
  }
  assert.throws(() => validateHistoryCandidate(null, sha));
  assert.throws(() => validateHistoryCandidate(result(), ''));
});

test('rejects missing, duplicate and unexpected journeys', () => {
  const candidate = result();
  assert.throws(() => validateHistoryCandidate({...candidate, journeys: candidate.journeys.slice(1)}, sha));
  assert.throws(() => validateHistoryCandidate({...candidate,
    journeys: [...candidate.journeys.slice(1), candidate.journeys[1]]}, sha));
  candidate.journeys[0].id = 'other';
  assert.throws(() => validateHistoryCandidate(candidate, sha));
});

test('rejects partial measurements, failed journeys and inconsistent medians', () => {
  const changes: Array<(candidate: PerformanceResult) => void> = [
    candidate => {candidate.journeys[0].runs.pop();},
    candidate => {candidate.journeys[0].expectedRepetitions = 2;},
    candidate => {candidate.journeys[0].medianDurationMs = 999;},
    candidate => {candidate.journeys[0].runs[0].durationMs = null;},
    candidate => {candidate.journeys[0].runs[0].repetition = 2;},
    candidate => {candidate.journeys[0].status = 'FAILED';},
  ];
  for (const change of changes) {
    const candidate = result();
    change(candidate);
    assert.throws(() => validateHistoryCandidate(candidate, sha));
  }
});

test('excludes optional HTTP failures, network errors and incomplete API measurements', () => {
  const changes: Array<(candidate: PerformanceResult) => void> = [
    candidate => candidate.journeys[0].runs[0].httpFailures.push({method: 'GET', path: '/api/admin/job/{id}', status: 500}),
    candidate => candidate.journeys[0].runs[0].httpFailures.push({method: 'GET', path: '/api/admin/job/{id}', error: 'NETWORK_ERROR'}),
    candidate => candidate.journeys[0].runs[0].incompleteApiTimings.push({method: 'GET', path: '/api/admin/job/{id}', reason: 'still-pending'}),
    candidate => {candidate.journeys[0].runs[0].apiTimings[0].status = 500;},
    candidate => {candidate.journeys[0].runs[0].apiTimings = [];},
  ];
  for (const change of changes) {
    const candidate = result();
    change(candidate);
    assert.throws(() => validateHistoryCandidate(candidate, sha), /not eligible for history/);
  }
});

test('rejects extra fields, raw identifiers and query strings rather than uploading them', () => {
  assert.throws(() => validateHistoryCandidate({...result(), token: 'secret'}, sha));
  for (const path of ['/api/admin/job/123', '/api/admin/job/{id}?token=secret']) {
    const candidate = result();
    candidate.journeys[0].runs[0].apiTimings[0].path = path;
    assert.throws(() => validateHistoryCandidate(candidate, sha));
  }
});

/**
 * Writes a test result to a temporary file and removes it after the check.
 * Allows file validation and upload behavior to be tested in isolation.
 */
function withResultFile(value: unknown, check: (file: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'tc-performance-history-test-'));
  try {
    const file = join(dir, 'result.json');
    writeFileSync(file, JSON.stringify(value));
    check(file);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

test('never invokes S3 with ineligible data', () => {
  withResultFile({...result(), status: 'FAILED'}, file => {
    assert.throws(() => saveHistoryCandidate(file, sha, () => assert.fail('Unexpected upload')));
  });
});

test('uploads canonical JSON with an immutable provisional history key', () => {
  const key = `staging/tbb/history/provisional/2026-12-03T09-30-00.123Z_${sha}.json`;
  withResultFile(result(), file => {
    // Duplicate JSON keys must not leave hidden raw values in the uploaded file.
    writeFileSync(file, '{"status":"hidden-value",' + JSON.stringify(result()).slice(1));
    const uri = saveHistoryCandidate(file, sha, args => {
      assert.deepEqual(args, ['s3api', 'put-object', '--region', 'eu-west-2', '--bucket',
        'opc-staging-performance-results', '--key', key, '--body', file, '--content-type',
        'application/json', '--if-none-match', '*']);
      assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), result());
      assert.doesNotMatch(readFileSync(file, 'utf8'), /hidden-value/);
    });
    assert.equal(uri, `s3://opc-staging-performance-results/${key}`);
  });
});

test('propagates a conditional write failure without overwriting history', () => {
  withResultFile(result(), file => {
    let calls = 0;
    assert.throws(() => saveHistoryCandidate(file, sha, () => {
      calls++;
      throw new Error('PreconditionFailed');
    }), /PreconditionFailed/);
    assert.equal(calls, 1);
  });
});
