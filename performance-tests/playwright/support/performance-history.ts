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
 * Validates staging performance results before they are stored for future use.
 * Requires the verified deployment SHA, all four critical journeys, three measured
 * repetitions per journey and complete API measurements without errors.
 * Reuses the standard result validation to reject unsafe or inconsistent data.
 * Saves eligible results in the provisional S3 history using unique keys and
 * conditional uploads to prevent overwriting existing results.
 * A successful test execution alone does not confirm that a run is healthy.
 */

import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {buildPerformanceResult} from './performance-result';
import type {JourneyEntry, PerformanceResult} from './performance-result';

export const BUCKET = 'opc-staging-performance-results';
export const HISTORY_PREFIX = 'staging/tbb/history/';
export const REGION = 'eu-west-2';
// TODO (roadmap 13-15): write classified healthy runs to history/ only.
// A successful execution is not evidence that a release has no regression.
export const PROVISIONAL_PREFIX = `${HISTORY_PREFIX}provisional/`;
export const JOURNEYS = new Set(['candidate-search', 'jobs', 'candidate-details', 'saved-search']);
const REPETITIONS = 3;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Checks that the result belongs to the verified staging deployment and contains
 * complete, sanitized measurements without API failures. Eligibility is not proof of health.
 */
export function validateHistoryCandidate(value: unknown, expectedSha: string): PerformanceResult {
  if (!/^[0-9a-f]{40}$/.test(expectedSha) || !isRecord(value) ||
      value.schemaVersion !== 1 || value.gitSha !== expectedSha ||
      value.environment !== 'staging' || value.target !== 'tbb' ||
      value.status !== 'SUCCESS' || typeof value.timestamp !== 'string' ||
      !Array.isArray(value.journeys) || value.journeys.length !== JOURNEYS.size) {
    throw new Error('Expected a successful full TBB staging result for the verified deployment SHA');
  }

  const entries: JourneyEntry[] = value.journeys.map((journey: unknown) => {
    if (!isRecord(journey) || typeof journey.id !== 'string' || !JOURNEYS.has(journey.id) ||
        journey.status !== 'SUCCESS' || journey.expectedRepetitions !== REPETITIONS) {
      throw new Error('All four critical journeys must complete three measured repetitions');
    }
    return {id: journey.id, expectedRepetitions: REPETITIONS, outcome: 'passed', payload: journey};
  });

  // Reuse the existing runtime contract, including sanitization, duplicate-ID checks,
  // ordered repetitions, timestamp validation and median calculation.
  const canonical = buildPerformanceResult({gitSha: expectedSha, environment: 'staging', target: 'tbb'},
      entries, 'passed', value.timestamp);
  if (canonical.status !== 'SUCCESS' || !isDeepStrictEqual(canonical, value)) {
    throw new Error('Result does not match the complete sanitized performance contract');
  }

  for (const journey of canonical.journeys) {
    for (const run of journey.runs) {
      // Even non-critical API failures can make a successful execution suspicious.
      if (run.httpFailures.length || run.incompleteApiTimings.length ||
          !run.apiTimings.length || run.apiTimings.some(timing => timing.status >= 400)) {
        throw new Error(`API failures or missing measurements in ${journey.id}; not eligible for history`);
      }
    }
  }
  return canonical;
}

/**
 * Validates and re-serializes the result before saving it to provisional S3 history.
 * Uses a conditional upload to protect existing historical measurements.
 */
export function saveHistoryCandidate(file: string, sha: string,
    putObject: (args: string[]) => void): string {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new Error('Cannot read canonical performance result JSON');
  }
  const result = validateHistoryCandidate(value, sha);
  // Re-serialize canonical fields; never upload hidden duplicate JSON keys.
  writeFileSync(file, JSON.stringify(result, null, 2) + '\n');
  const key = `${PROVISIONAL_PREFIX}${result.timestamp.replace(/:/g, '-')}_${result.gitSha}.json`;
  putObject(['s3api', 'put-object', '--region', REGION, '--bucket', BUCKET,
    '--key', key, '--body', file, '--content-type', 'application/json', '--if-none-match', '*']);
  return `s3://${BUCKET}/${key}`;
}

/**
 * Provides the command-line entry point used by CI to save performance history.
 * Reads the result file and expected deployment SHA, then reports upload failures.
 */
function main(): void {
  const [file] = process.argv.slice(2);
  if (!file) throw new Error('Usage: performance-history.ts <performance-result.json>');
  const uri = saveHistoryCandidate(file, process.env.EXPECTED_SHA ?? '', args => {
    try {
      execFileSync('aws', args, {stdio: ['ignore', 'ignore', 'inherit']});
    } catch {
      throw new Error('Conditional S3 upload failed; check AWS access or whether the object already exists.');
    }
  });
  console.log(`Saved provisional performance result: ${uri}`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`[performance-history] ${error instanceof Error ? error.message : 'Unknown failure'}`);
    process.exitCode = 1;
  }
}
