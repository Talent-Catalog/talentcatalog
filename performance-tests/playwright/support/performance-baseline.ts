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

import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {BUCKET, HISTORY_PREFIX, JOURNEYS, PROVISIONAL_PREFIX, REGION,
  validateHistoryCandidate} from './performance-history';
import type {PerformanceResult} from './performance-result';

const SAMPLE_COUNT = 5;
const BASELINE_KEY = 'staging/tbb/baseline.json';
const COLLECTING = 'COLLECTING BASELINE';
type ReadyStatus = 'READY' | 'PROVISIONAL';
type Aws = (args: string[]) => string;

// TC-1632 uses immutable timestamp/SHA keys. Sorting these keys selects the
// newest runs without downloading the entire history. Ignore other namespaces.
const SAMPLE_NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z_[0-9a-f]{40}\.json$/;

function sampleKeys(keys: string[], prefix: string): string[] {
  return [...new Set(keys.filter(key => key.startsWith(prefix) &&
      SAMPLE_NAME.test(key.slice(prefix.length))))].sort().reverse();
}

function latestSamples(keys: string[], prefix: string, file: string, aws: Aws): PerformanceResult[] {
  const samples: PerformanceResult[] = [];
  for (const key of sampleKeys(keys, prefix)) {
    // AWS errors must propagate: inaccessible history is not empty history.
    aws(['get-object', '--key', key, file]);
    try {
      const value = JSON.parse(readFileSync(file, 'utf8'));
      const sha = key.slice(-45, -5);
      const sample = validateHistoryCandidate(value, sha);
      const expectedKey = `${prefix}${sample.timestamp.replace(/:/g, '-')}_${sample.gitSha}.json`;
      if (key !== expectedKey) throw new Error('History key does not match result');
      samples.push(sample);
    } catch {
      // Never print contents or arbitrary keys from invalid history objects.
      console.warn('[performance-baseline] Skipping an invalid history sample');
    }
    if (samples.length === SAMPLE_COUNT) break;
  }
  return samples;
}

function summarize(samples: PerformanceResult[], readyStatus: ReadyStatus) {
  const journeys = [...JOURNEYS].map(id => {
    // One sample per run: the already validated median of its three repetitions.
    const values = samples.flatMap(sample => sample.journeys
        .filter(journey => journey.id === id && journey.medianDurationMs !== null)
        .map(journey => journey.medianDurationMs as number)).sort((a, b) => a - b);
    return {
      id,
      sampleCount: values.length,
      medianDurationMs: values.length === SAMPLE_COUNT ? values[2] : null,
      status: values.length === SAMPLE_COUNT ? readyStatus : COLLECTING,
    };
  });
  return {
    status: journeys.every(journey => journey.status === readyStatus) ? readyStatus : COLLECTING,
    journeys,
  };
}

export function calculateAndSaveBaseline(runAws: Aws) {
  const aws: Aws = args => runAws(['s3api', args[0], '--region', REGION,
    '--bucket', BUCKET, '--no-cli-pager', ...args.slice(1)]);
  const directory = mkdtempSync(join(tmpdir(), 'tc-performance-baseline-'));
  try {
    // AWS CLI automatically paginates this list. A JSON null means no objects.
    const response: unknown = JSON.parse(aws(['list-objects-v2', '--prefix', HISTORY_PREFIX,
      '--query', 'Contents[].Key', '--output', 'json']));
    if (response !== null && (!Array.isArray(response) ||
        !response.every(key => typeof key === 'string'))) {
      throw new Error('Unexpected S3 history listing');
    }
    const keys: string[] = response ?? [];
    const sampleFile = join(directory, 'sample.json');
    // Direct history/ objects are reserved for explicitly classified healthy runs.
    const healthy = summarize(latestSamples(keys, HISTORY_PREFIX, sampleFile, aws), 'READY');
    const provisional = healthy.status === 'READY' ? null : summarize(
        latestSamples(keys, PROVISIONAL_PREFIX, sampleFile, aws), 'PROVISIONAL');
    const baseline = {schemaVersion: 1, environment: 'staging', target: 'tbb',
      ...healthy, provisional};
    const baselineFile = join(directory, 'baseline.json');
    writeFileSync(baselineFile, JSON.stringify(baseline, null, 2) + '\n');
    aws(['put-object', '--key', BASELINE_KEY, '--body', baselineFile,
      '--content-type', 'application/json']);
    return baseline;
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
}

if (require.main === module) {
  try {
    const baseline = calculateAndSaveBaseline(args => execFileSync('aws', args, {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 16 * 1024 * 1024,
    }));
    console.log(`[performance-baseline] ${baseline.status}`);
    for (const journey of baseline.journeys) {
      console.log(`${journey.id}: ${journey.sampleCount}/${SAMPLE_COUNT}` +
          (journey.medianDurationMs === null ? '' : `, ${journey.medianDurationMs} ms`));
    }
    if (baseline.provisional) {
      console.log(`[performance-baseline] Bootstrap candidate: ${baseline.provisional.status}`);
      for (const journey of baseline.provisional.journeys) {
        console.log(`${journey.id}: ${journey.sampleCount}/${SAMPLE_COUNT}` +
            (journey.medianDurationMs === null ? '' : `, ${journey.medianDurationMs} ms`));
      }
    }
    console.log(`Saved s3://${BUCKET}/${BASELINE_KEY}`);
  } catch (error) {
    console.error(`[performance-baseline] ${error instanceof Error ? error.message : 'Unknown failure'}`);
    process.exitCode = 1;
  }
}
