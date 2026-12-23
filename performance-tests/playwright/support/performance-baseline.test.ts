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
 * Unit tests for calculating and saving the rolling staging performance baseline.
 * Verifies that the latest five valid healthy runs are selected and that each
 * journey uses the median rather than the average of its historical durations.
 * Checks that invalid samples are skipped, provisional history stays separate,
 * and insufficient history leaves the baseline in COLLECTING BASELINE status.
 * Uses mocked S3 operations to test storage failures without accessing AWS.
 */

import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {calculateAndSaveBaseline} from './performance-baseline';
import {BUCKET, HISTORY_PREFIX, JOURNEYS, PROVISIONAL_PREFIX, REGION} from './performance-history';
import {buildPerformanceResult} from './performance-result';
import type {PerformanceResult} from './performance-result';

const sha = 'a'.repeat(40);
/** Builds a valid synthetic run with predictable journey durations for median tests. */
function sample(day: number, duration: number): PerformanceResult {
  const timestamp = `2026-12-${String(day).padStart(2, '0')}T09:30:00.123Z`;
  return buildPerformanceResult({gitSha: sha, environment: 'staging', target: 'tbb'},
      [...JOURNEYS].map((id, offset) => ({id, expectedRepetitions: 3, outcome: 'passed', payload: {
        id, expectedRepetitions: 3, runs: [duration + 1, duration - 1, duration].map((ms, i) => ({
          repetition: i + 1, durationMs: ms + offset,
          apiTimings: [{method: 'GET', path: '/api/admin/job/{id}', status: 200, durationMs: 5}],
          httpFailures: [], incompleteApiTimings: [],
        })),
      }})), 'passed', timestamp);
}

/** Creates the same timestamp and SHA-based key used by S3 history. */
function key(result: PerformanceResult, prefix = HISTORY_PREFIX): string {
  return `${prefix}${result.timestamp.replace(/:/g, '-')}_${result.gitSha}.json`;
}

/**
 * Simulates S3 listing, downloads and uploads and records their behavior.
 * Allows baseline calculations and storage errors to be tested without AWS credentials.
 */
function mockS3(objects: Map<string, unknown>, failure?: string) {
  const reads: string[] = [];
  const writes: unknown[] = [];
  const aws = (args: string[]): string => {
    assert.equal(args[0], 's3api');
    assert.equal(args[args.indexOf('--bucket') + 1], BUCKET);
    assert.equal(args[args.indexOf('--region') + 1], REGION);
    if (args[1] === failure) throw new Error('S3 unavailable');
    if (args[1] === 'list-objects-v2') {
      assert.equal(args[args.indexOf('--prefix') + 1], HISTORY_PREFIX);
      return JSON.stringify(objects.size ? [...objects.keys()] : null);
    }
    const objectKey = args[args.indexOf('--key') + 1];
    if (args[1] === 'get-object') {
      reads.push(objectKey);
      const value = objects.get(objectKey);
      assert.notEqual(value, undefined);
      writeFileSync(args[args.length - 1], typeof value === 'string' ? value : JSON.stringify(value));
    } else if (args[1] === 'put-object') {
      assert.equal(objectKey, 'staging/tbb/baseline.json');
      writes.push(JSON.parse(readFileSync(args[args.indexOf('--body') + 1], 'utf8')));
    } else {
      assert.fail(`Unexpected S3 operation: ${args[1]}`);
    }
    return '{}';
  };
  return {aws, reads, writes};
}

/** Creates synthetic history for selected days and prefixes to test sample selection. */
function history(days: number[], prefix = HISTORY_PREFIX): Map<string, unknown> {
  return new Map(days.map(day => {
    const result = sample(day, day * 100);
    return [key(result, prefix), result];
  }));
}

test('no history or fewer than five healthy samples remains collecting', () => {
  for (const days of [[], [1, 2, 3, 4]]) {
    const {aws, writes} = mockS3(history(days));
    const result = calculateAndSaveBaseline(aws);
    assert.equal(result.status, 'COLLECTING BASELINE');
    assert.ok(result.journeys.every(j => j.sampleCount === days.length &&
        j.medianDurationMs === null && j.status === 'COLLECTING BASELINE'));
    assert.deepEqual(writes, [result]);
  }
});

test('selects the newest five valid healthy runs and calculates each median independently', () => {
  const objects = history([4, 1, 6, 3, 5, 2]);
  // Latest five values: 200, 300, 400, 500, 9000 (median 400, not mean).
  const outlier = sample(6, 9000);
  objects.set(key(outlier), outlier);
  const {aws, reads, writes} = mockS3(objects);
  const result = calculateAndSaveBaseline(aws);
  assert.equal(result.status, 'READY');
  assert.equal(result.provisional, null);
  assert.deepEqual(result.journeys.map(j => j.medianDurationMs), [400, 401, 402, 403]);
  assert.ok(result.journeys.every(j => j.sampleCount === 5 && j.status === 'READY'));
  assert.equal(reads.length, 5);
  assert.ok(!reads.includes(key(sample(1, 100))));
  assert.deepEqual(writes, [result]);
});

test('excludes failed, regression, incomplete, malformed and mis-keyed history', () => {
  const objects = history([1, 2, 3, 4, 5]);
  for (const [day, status] of [[6, 'FAILED'], [7, 'REGRESSION'], [8, 'INCOMPLETE']] as const) {
    const invalid = {...sample(day, 9999), status};
    objects.set(key(invalid as PerformanceResult), invalid);
  }
  const incomplete = sample(9, 9999);
  incomplete.journeys.pop();
  objects.set(key(incomplete), incomplete);
  objects.set(key(sample(10, 1000)), 'not JSON');
  objects.set(key(sample(11, 1100)), sample(12, 1200));
  const suspicious = sample(13, 1300);
  suspicious.journeys[0].runs[0].httpFailures.push({method: 'GET', path: '/api/admin/job/{id}', status: 500});
  objects.set(key(suspicious), suspicious);
  const {aws} = mockS3(objects);
  const result = calculateAndSaveBaseline(aws);
  assert.equal(result.status, 'READY');
  assert.equal(result.journeys[0].medianDurationMs, 300);
});

test('keeps the provisional bootstrap separate and never marks it healthy', () => {
  const objects = new Map([...history([1, 2]), ...history([3, 4, 5, 6, 7], PROVISIONAL_PREFIX),
    ...history([8, 9, 10, 11, 12], `${HISTORY_PREFIX}failed/`)]);
  const {aws, reads, writes} = mockS3(objects);
  const result = calculateAndSaveBaseline(aws);
  assert.equal(result.status, 'COLLECTING BASELINE');
  assert.equal(result.journeys[0].sampleCount, 2);
  assert.equal(result.journeys[0].medianDurationMs, null);
  assert.equal(result.provisional?.status, 'PROVISIONAL');
  assert.equal(result.provisional?.journeys[0].medianDurationMs, 500);
  assert.ok(!reads.some(key => key.includes('/failed/')));
  assert.deepEqual(writes, [result]);
});

test('fewer than five provisional samples does not produce a candidate median', () => {
  const {aws} = mockS3(history([1, 2, 3, 4], PROVISIONAL_PREFIX));
  const result = calculateAndSaveBaseline(aws);
  assert.equal(result.provisional?.status, 'COLLECTING BASELINE');
  assert.equal(result.provisional?.journeys[0].medianDurationMs, null);
});

test('S3 listing and download errors do not overwrite the baseline; upload errors propagate', () => {
  for (const failure of ['list-objects-v2', 'get-object', 'put-object']) {
    const {aws, writes} = mockS3(history([1, 2, 3, 4, 5]), failure);
    assert.throws(() => calculateAndSaveBaseline(aws), /S3 unavailable/);
    assert.deepEqual(writes, []);
  }
});
