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

import assert from 'node:assert/strict';
import {test} from '@playwright/test';
import {readMetadata, buildPerformanceResult, normalizePayload} from '../../support/performance-result';
import type {JourneyEntry, SuiteStatus} from '../../support/performance-result';

// Fixtures deliberately allow malformed data so the runtime validator is tested.
interface RawRun {
  repetition: number;
  durationMs: unknown;
  apiTimings: unknown[];
  httpFailures: unknown[];
  incompleteApiTimings: unknown[];
}

type FixtureEntry = JourneyEntry & {
  payload: {id: string; expectedRepetitions: number; runs: RawRun[]};
};

const env = {
  PLAYWRIGHT_PERF_GIT_SHA: 'a'.repeat(40),
  PLAYWRIGHT_PERF_ENVIRONMENT: 'staging',
  PLAYWRIGHT_PERF_TARGET: 'tbb',
};
const metadata = readMetadata(env);
const timestamp = '2026-11-25T15:00:00.000Z';
const run = (repetition: number, durationMs: unknown): RawRun => ({
  repetition, durationMs, apiTimings: [], httpFailures: [], incompleteApiTimings: [],
});
const entry = (id = 'candidate-search'): FixtureEntry => ({
  id, expectedRepetitions: 3, outcome: 'passed',
  payload: {id, expectedRepetitions: 3, runs: [run(1, 30), run(2, 10), run(3, 20)]},
});
const build = (entries: JourneyEntry[], status: SuiteStatus = 'passed') => buildPerformanceResult(metadata, entries, status, timestamp);

test('exports a versioned result and median for arbitrary journey IDs', () => {
  const result = build([entry(), entry('new-journey')]);
  assert.equal(result.schemaVersion, 1);
  assert.equal(result.gitSha, env.PLAYWRIGHT_PERF_GIT_SHA);
  assert.equal(result.timestamp, timestamp);
  assert.equal(result.environment, 'staging');
  assert.equal(result.target, 'tbb');
  assert.equal(result.status, 'SUCCESS');
  assert.deepEqual(result.journeys.map(journey => [journey.id, journey.medianDurationMs]),
      [['candidate-search', 20], ['new-journey', 20]]);
});

test('requires deployment metadata and rejects unrelated targets', () => {
  for (const patch of [{PLAYWRIGHT_PERF_GIT_SHA: undefined}, {PLAYWRIGHT_PERF_GIT_SHA: 'bad'},
    {PLAYWRIGHT_PERF_ENVIRONMENT: 'local'}, {PLAYWRIGHT_PERF_TARGET: 'opc'},
    {PLAYWRIGHT_PERF_BASE_URL: 'https://example.com/admin-portal/'},
    {PLAYWRIGHT_PERF_BASE_URL: 'https://user:password@tctalent-test.org/admin-portal/'},
    {PLAYWRIGHT_PERF_BASE_URL: 'https://tctalent-test.org/admin-portal/?token=secret'}]) {
    assert.throws(() => readMetadata({...env, ...patch}));
  }
  assert.throws(() => buildPerformanceResult(metadata, [entry()], 'passed', 'not a timestamp'));
  assert.throws(() => buildPerformanceResult(metadata, [entry()], 'passed', '2026-02-30T00:00:00.000Z'));
});

test('retains partial repetitions without inventing a median', () => {
  const item = entry();
  item.payload.runs = [run(1, 10), run(2, null)];
  const result = build([item]);
  assert.equal(result.status, 'INCOMPLETE');
  assert.equal(result.journeys[0].medianDurationMs, null);
  assert.equal(result.journeys[0].runs.length, 2);
});

test('failed tests and prerequisites cannot produce successful results', () => {
  const item = entry();
  item.outcome = 'failed';
  assert.equal(build([item]).journeys[0].status, 'FAILED');
  assert.equal(build([entry()], 'failed').status, 'FAILED');
  assert.equal(build([{...entry(), outcome: 'skipped', payload: undefined}], 'failed').status, 'FAILED');
  assert.equal(build([entry()], 'interrupted').status, 'INCOMPLETE');
  assert.equal(build([{...entry(), outcome: 'timedOut'}]).status, 'FAILED');
});

test('missing and malformed attachments are not successful', () => {
  assert.equal(build([{...entry(), payload: undefined}]).journeys[0].issue, 'MISSING_RESULT');
  assert.equal(build([{...entry(), invalidAttachment: true}]).journeys[0].issue, 'INVALID_RESULT');
  assert.equal(build([{...entry(), payload: {}}]).journeys[0].issue, 'INVALID_RESULT');
  assert.equal(build([]).status, 'INCOMPLETE');
});

test('rejects duplicates, wrong repetition indices, and non-finite or negative measurements', () => {
  assert.throws(() => build([entry(), entry()]));
  for (const bad of [-1, Infinity, NaN, '10']) {
    const item = entry();
    item.payload.runs[0].durationMs = bad;
    assert.throws(() => normalizePayload(item.payload, item.id, 3));
    assert.equal(build([item]).status, 'INCOMPLETE');
  }
  const item = entry();
  item.payload.runs[0].repetition = 2;
  assert.throws(() => normalizePayload(item.payload, item.id, 3));
});

test('exports only sanitized API measurements, including network failures and incomplete requests', () => {
  const item = entry();
  const first = item.payload.runs[0];
  first.apiTimings = [{method: 'GET', path: '/api/admin/job/123?token=secret', status: 200, durationMs: 5, body: 'secret'}];
  first.httpFailures = [{method: 'GET', path: '/api/admin/candidate/private-name', error: 'secret'}];
  first.incompleteApiTimings = [{method: 'POST', path: '/api/admin/candidate/search', reason: 'still-pending'}];
  const result = build([item]);
  const measured = result.journeys[0].runs[0];
  assert.deepEqual(measured.apiTimings, [{method: 'GET', path: '/api/admin/job/{id}', status: 200, durationMs: 5}]);
  assert.deepEqual(measured.httpFailures, [{method: 'GET', path: '/api/admin/candidate/{id}', error: 'NETWORK_ERROR'}]);
  assert.equal(measured.incompleteApiTimings[0].reason, 'still-pending');
  assert.doesNotMatch(JSON.stringify(result), /secret|private-name/);
});

test('rejects invalid API data and mismatched journey metadata', () => {
  const item = entry();
  item.payload.runs[0].apiTimings = [{method: 'GET', path: '/api/admin/job/123', status: 900, durationMs: 5}];
  assert.equal(build([item]).journeys[0].issue, 'INVALID_RESULT');
  assert.equal(build([{...entry(), expectedRepetitions: 4}]).status, 'INCOMPLETE');
  assert.equal(build([{...entry(), id: 'jobs'}]).status, 'INCOMPLETE');
});

test('preserves new journey route names and masks both raw and pre-redacted IDs', () => {
  const item = entry('candidate-details');
  const saved = entry('saved-search');
  const paths = ['/api/admin/candidate/number/:candidateNumber',
    '/api/admin/candidate/number/search', '/api/admin/candidate-saved-list/:id'];
  const savedPaths = ['/api/admin/saved-search/:id/load',
    '/api/admin/saved-search-candidate/:id/search-paged'];
  const fixtures: [FixtureEntry, string[]][] = [[item, paths], [saved, savedPaths]];
  for (const [journey, routes] of fixtures) {
    journey.payload.runs[0].apiTimings = routes.map(path => ({method: 'GET', path, status: 200, durationMs: 15}));
  }
  const result = build([item, saved]);
  assert.equal(result.status, 'SUCCESS');
  assert.deepEqual(result.journeys.map(j => j.runs[0].apiTimings.map(api => api.path)), [
    ['/api/admin/candidate/number/{id}', '/api/admin/candidate/number/{id}', '/api/admin/candidate-saved-list/{id}'],
    ['/api/admin/saved-search/{id}/load', '/api/admin/saved-search-candidate/{id}/search-paged'],
  ]);
  for (const journey of result.journeys) {
    assert.deepEqual(normalizePayload(journey, journey.id, 3).runs, journey.runs);
  }
});
