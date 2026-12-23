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
 * Compares the latest validated staging performance result against the confirmed
 * healthy baseline from S3 before the history and baseline are updated.
 * Matches journeys by ID and calculates the difference in milliseconds and
 * percentage using their median durations. Positive values indicate slower results;
 * negative values indicate faster results.
 * Returns null differences when a valid comparison cannot be made and ignores
 * provisional baseline values. Classifies comparable journeys using both signed
 * differences and configurable thresholds, then writes a reporting-only JSON file.
 */

import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {BASELINE_KEY, SAMPLE_COUNT} from './performance-baseline';
import {BUCKET, REGION, validateHistoryCandidate} from './performance-history';
import {classifyChange, DEFAULT_THRESHOLDS, readClassificationThresholds,
  validateClassificationThresholds} from './performance-classification';
import type {ClassificationThresholds} from './performance-classification';
import type {PerformanceResult} from './performance-result';

type Aws = (args: string[]) => string;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Matches current measurements to the confirmed healthy baseline by journey ID.
 * Calculates signed differences and classifies them without changing the original
 * measurements. Unavailable comparisons have a null classification.
 */
export function compareAgainstBaseline(result: PerformanceResult, baseline: unknown,
    thresholds: ClassificationThresholds = DEFAULT_THRESHOLDS) {
  validateClassificationThresholds(thresholds);
  if (baseline !== null && (!isRecord(baseline) || baseline.schemaVersion !== 1 ||
      baseline.environment !== result.environment || baseline.target !== result.target ||
      (baseline.status !== 'READY' && baseline.status !== 'COLLECTING BASELINE') ||
      !Array.isArray(baseline.journeys))) {
    throw new Error('Invalid staging performance baseline');
  }

  const ready = isRecord(baseline) && baseline.status === 'READY';
  const baselineJourneys: unknown[] = isRecord(baseline) && Array.isArray(baseline.journeys)
      ? baseline.journeys : [];
  return {
    schemaVersion: 1,
    gitSha: result.gitSha,
    timestamp: result.timestamp,
    environment: result.environment,
    target: result.target,
    baselineStatus: ready ? 'READY' : 'COLLECTING BASELINE',
    classificationMode: 'REPORTING_ONLY',
    thresholds,
    journeys: result.journeys.map(journey => {
      const matches = baselineJourneys.filter((entry): entry is Record<string, unknown> =>
          isRecord(entry) && entry.id === journey.id);
      const entry = matches[0];
      const baselineMs = ready && matches.length === 1 && entry.status === 'READY' &&
          entry.sampleCount === SAMPLE_COUNT && validDuration(entry.medianDurationMs)
          ? entry.medianDurationMs : null;
      const currentMs = journey.medianDurationMs;
      const differenceMs = baselineMs !== null && currentMs !== null
          ? currentMs - baselineMs : null;
      const percentage = baselineMs !== null && baselineMs > 0 && differenceMs !== null
          ? differenceMs / baselineMs * 100 : null;
      const percentageDifference = percentage !== null && Number.isFinite(percentage)
          ? percentage : null;
      return {
        id: journey.id,
        baselineMs,
        currentMs,
        differenceMs,
        percentageDifference,
        classification: classifyChange(differenceMs, percentageDifference, thresholds),
      };
    }),
  };
}

/**
 * Reads the exact baseline object from S3, returning null if it does not exist.
 * Separates normal baseline collection from AWS access or JSON errors.
 */
function readBaseline(runAws: Aws): unknown {
  const aws: Aws = args => runAws(['s3api', args[0], '--region', REGION,
    '--bucket', BUCKET, '--no-cli-pager', ...args.slice(1)]);
  // The existing IAM policy permits listing this exact prefix. An absent object
  // is normal on the first run; an AWS access or download error is not.
  const keys: unknown = JSON.parse(aws(['list-objects-v2', '--prefix', BASELINE_KEY,
    '--query', 'Contents[].Key', '--output', 'json']));
  if (keys !== null && (!Array.isArray(keys) || !keys.every(key => typeof key === 'string'))) {
    throw new Error('Unexpected S3 baseline listing');
  }
  if (keys === null || !keys.includes(BASELINE_KEY)) return null;

  const directory = mkdtempSync(join(tmpdir(), 'tc-performance-comparison-'));
  try {
    const file = join(directory, 'baseline.json');
    aws(['get-object', '--key', BASELINE_KEY, file]);
    let baseline: unknown;
    try {
      baseline = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      throw new Error('Cannot read staging performance baseline JSON');
    }
    if (baseline === null) throw new Error('Invalid staging performance baseline');
    return baseline;
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
}

/**
 * Validates the current result against the expected deployment SHA, then compares
 * it with the S3 baseline and writes the classified comparison JSON. A reported
 * regression is not an execution failure.
 */
export function compareAndSaveResult(resultFile: string, outputFile: string, sha: string,
    runAws: Aws, thresholds: ClassificationThresholds = DEFAULT_THRESHOLDS) {
  const result = validateHistoryCandidate(JSON.parse(readFileSync(resultFile, 'utf8')), sha);
  const comparison = compareAgainstBaseline(result, readBaseline(runAws), thresholds);
  writeFileSync(outputFile, JSON.stringify(comparison, null, 2) + '\n');
  return comparison;
}

if (require.main === module) {
  try {
    const [resultFile, outputFile] = process.argv.slice(2);
    if (!resultFile || !outputFile) {
      throw new Error('Usage: performance-comparison.ts <performance-result.json> <comparison.json>');
    }
    const comparison = compareAndSaveResult(resultFile, outputFile, process.env.EXPECTED_SHA ?? '',
        args => execFileSync('aws', args, {
          encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
        }), readClassificationThresholds(process.env));
    console.log(`[performance-comparison] ${comparison.baselineStatus}; saved ${outputFile}`);
    for (const journey of comparison.journeys) {
      console.log(`[performance-comparison] ${journey.id}: ${journey.classification ?? 'NOT CLASSIFIED'} (reporting only)`);
    }
  } catch (error) {
    console.error(`[performance-comparison] ${error instanceof Error ? error.message : 'Unknown failure'}`);
    process.exitCode = 1;
  }
}
