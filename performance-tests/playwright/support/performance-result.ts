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

import type {IncompleteApiTiming, MeasuredRun} from './measurement-types';

export type PerformanceExecutionStatus = 'SUCCESS' | 'FAILED' | 'INCOMPLETE';
export type SuiteStatus = 'passed' | 'failed' | 'timedout' | 'interrupted';
export type JourneyOutcome = 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';
export type JourneyIssue = 'INVALID_RESULT' | 'MISSING_RESULT' | 'TEST_FAILED' |
    'TEST_NOT_COMPLETED' | 'INCOMPLETE_MEASUREMENTS';

export interface PerformanceMetadata {
  gitSha: string;
  environment: 'staging';
  target: 'tbb';
}

export interface JourneyEntry {
  id: string;
  expectedRepetitions: number;
  outcome?: JourneyOutcome;
  payload?: unknown;
  invalidAttachment?: boolean;
}

export interface JourneyPayload {
  id: string;
  expectedRepetitions: number;
  medianDurationMs: number | null;
  runs: MeasuredRun[];
}

export interface JourneyResult extends JourneyPayload {
  status: PerformanceExecutionStatus;
  issue?: JourneyIssue;
}

export interface PerformanceResult extends PerformanceMetadata {
  schemaVersion: 1;
  timestamp: string;
  status: PerformanceExecutionStatus;
  journeys: JourneyResult[];
}

export const JOURNEY_ANNOTATION = 'performance-journey';
export const JOURNEY_ATTACHMENT = 'performance-journey-result.json';
const STATIC_API_SEGMENTS = new Set([
  'api', 'admin', 'candidate', 'job', 'saved-search', 'saved-search-candidate',
  'saved-list', 'search', 'search-paged', 'details', 'list', 'count',
  'candidate-saved-list', 'number', 'load',
]);

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value);
}

function validCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function validDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function validHttpStatus(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599;
}

/** The caller must verify the deployment SHA using the existing verification script. */
export function readMetadata(env: Readonly<Record<string, string | undefined>>): PerformanceMetadata {
  const gitSha = env.PLAYWRIGHT_PERF_GIT_SHA;
  requireThat(typeof gitSha === 'string' && /^[0-9a-f]{40}$/.test(gitSha),
      'A verified deployment SHA (PLAYWRIGHT_PERF_GIT_SHA) is required');
  requireThat(env.PLAYWRIGHT_PERF_ENVIRONMENT === 'staging',
      'PLAYWRIGHT_PERF_ENVIRONMENT must be staging');
  requireThat(env.PLAYWRIGHT_PERF_TARGET === 'tbb', 'PLAYWRIGHT_PERF_TARGET must be tbb');
  let url: URL;
  try {
    url = new URL(env.PLAYWRIGHT_PERF_BASE_URL?.trim() ||
        'https://tctalent-test.org/admin-portal/');
  } catch {
    throw new Error('Invalid performance target URL');
  }
  requireThat(url.origin === 'https://tctalent-test.org' &&
      /^\/admin-portal\/?$/.test(url.pathname) && !url.username && !url.password &&
      !url.search && !url.hash, 'Canonical results require the TBB staging Admin Portal');
  return {gitSha, environment: 'staging', target: 'tbb'};
}

function normalizePath(value: unknown): string {
  requireThat(typeof value === 'string' && value.startsWith('/api/'), 'Invalid API path');
  // Unknown path segments may be personal identifiers; never export them verbatim.
  return '/' + value.split(/[?#]/, 1)[0].split('/').filter(Boolean)
      .map((segment, index, segments) => {
        // Candidate numbers may contain letters, including a known route word.
        const candidateNumber = index === 4 && segments[0] === 'api' &&
            segments[1] === 'admin' && segments[2] === 'candidate' && segments[3] === 'number';
        return !candidateNumber && STATIC_API_SEGMENTS.has(segment) ? segment : '{id}';
      }).join('/');
}

function endpoint(value: unknown): {method: string; path: string} {
  requireThat(isRecord(value) && typeof value.method === 'string' &&
      /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(value.method), 'Invalid API method');
  return {method: value.method, path: normalizePath(value.path)};
}

function normalizeRun(value: unknown, repetition: number): MeasuredRun {
  requireThat(isRecord(value) && value.repetition === repetition &&
      (value.durationMs === null || validDuration(value.durationMs)), 'Invalid measured repetition');
  requireThat(Array.isArray(value.apiTimings) && Array.isArray(value.httpFailures) &&
      Array.isArray(value.incompleteApiTimings), 'Missing API measurements');
  const apiTimings = value.apiTimings.map((timing: unknown) => {
    requireThat(isRecord(timing) && validHttpStatus(timing.status) &&
        validDuration(timing.durationMs), 'Invalid API timing');
    return {...endpoint(timing), status: timing.status, durationMs: timing.durationMs};
  });
  const httpFailures = value.httpFailures.map((failure: unknown) => {
    requireThat(isRecord(failure), 'Invalid API failure');
    const route = endpoint(failure);
    if (failure.status !== undefined) {
      requireThat(validHttpStatus(failure.status), 'Invalid HTTP failure status');
      return {...route, status: failure.status};
    }
    return {...route, error: 'NETWORK_ERROR'};
  });
  const incompleteApiTimings = value.incompleteApiTimings.map((timing: unknown): IncompleteApiTiming => {
    requireThat(isRecord(timing) &&
        (timing.reason === 'still-pending' || timing.reason === 'timing-unavailable'),
        'Invalid incomplete timing reason');
    return {...endpoint(timing), reason: timing.reason};
  });
  return {repetition, durationMs: value.durationMs, apiTimings, httpFailures, incompleteApiTimings};
}

/** Construct a safe common payload; recompute its median from completed measurements. */
export function normalizePayload(
    value: unknown, id: string, expectedRepetitions: number
): JourneyPayload {
  requireThat(validId(id) && validCount(expectedRepetitions) && isRecord(value) &&
      value.id === id && value.expectedRepetitions === expectedRepetitions &&
      Array.isArray(value.runs) && value.runs.length <= expectedRepetitions, 'Invalid journey result');
  const runs = value.runs.map((run: unknown, i) => normalizeRun(run, i + 1));
  const durations = runs.map(run => run.durationMs);
  let medianDurationMs: number | null = null;
  if (durations.length === expectedRepetitions && durations.every(validDuration)) {
    durations.sort((a, b) => a - b);
    const middle = Math.floor(durations.length / 2);
    medianDurationMs = durations.length % 2 ? durations[middle] :
        durations[middle - 1] / 2 + durations[middle] / 2;
  }
  return {id, expectedRepetitions, medianDurationMs, runs};
}

/** Execution status is not a performance classification or a baseline eligibility decision. */
export function buildPerformanceResult(
    metadata: PerformanceMetadata, entries: readonly JourneyEntry[],
    suiteStatus: SuiteStatus, timestamp: string
): PerformanceResult {
  requireThat(isRecord(metadata) && typeof metadata.gitSha === 'string' &&
      /^[0-9a-f]{40}$/.test(metadata.gitSha) && metadata.environment === 'staging' &&
      metadata.target === 'tbb', 'Invalid performance metadata');
  requireThat(typeof timestamp === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(timestamp) &&
      Number.isFinite(Date.parse(timestamp)) && new Date(timestamp).toISOString() === timestamp,
      'Invalid UTC timestamp');
  requireThat(['passed', 'failed', 'timedout', 'interrupted'].includes(suiteStatus),
      'Invalid suite status');
  requireThat(Array.isArray(entries), 'Missing selected journeys');
  const seen = new Set<string>();
  const journeys: JourneyResult[] = entries.map((entry: JourneyEntry) => {
    const {id, expectedRepetitions, outcome} = entry;
    requireThat(validId(id) && validCount(expectedRepetitions) && !seen.has(id),
        'Invalid or duplicate journey declaration');
    seen.add(id);
    const failed = outcome === 'failed' || outcome === 'timedOut';
    let measurement: JourneyPayload = {id, expectedRepetitions, medianDurationMs: null, runs: []};
    let issue: JourneyIssue | undefined;
    if (entry.invalidAttachment) {
      issue = 'INVALID_RESULT';
    } else if (entry.payload === undefined) {
      issue = 'MISSING_RESULT';
    } else {
      try {
        measurement = normalizePayload(entry.payload, id, expectedRepetitions);
      } catch {
        issue = 'INVALID_RESULT';
      }
    }
    if (!issue && outcome !== 'passed') issue = failed ? 'TEST_FAILED' : 'TEST_NOT_COMPLETED';
    if (!issue && measurement.medianDurationMs === null) issue = 'INCOMPLETE_MEASUREMENTS';
    const status: PerformanceExecutionStatus = failed ? 'FAILED' : issue ? 'INCOMPLETE' : 'SUCCESS';
    return {...measurement, status, ...(issue ? {issue} : {})};
  });
  const status: PerformanceExecutionStatus = suiteStatus === 'failed' || suiteStatus === 'timedout' ||
      journeys.some(journey => journey.status === 'FAILED') ? 'FAILED' :
      suiteStatus !== 'passed' || journeys.length === 0 ||
      journeys.some(journey => journey.status !== 'SUCCESS') ? 'INCOMPLETE' : 'SUCCESS';
  return {
    schemaVersion: 1, gitSha: metadata.gitSha, timestamp, environment: metadata.environment,
    target: metadata.target, status, journeys,
  };
}
