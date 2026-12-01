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
import {test, type TestContext} from 'node:test';
import {mkdtemp, readFile, rm, writeFile, access} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import type {FullConfig, Suite} from '@playwright/test/reporter';
import Reporter from '../../support/performance-result-reporter';
import {JOURNEY_ANNOTATION, JOURNEY_ATTACHMENT} from '../../support/performance-result';
import type {JourneyOutcome, PerformanceResult} from '../../support/performance-result';

interface MockAttachment {
  name: string;
  contentType: string;
  body?: Buffer;
  path?: string;
}

interface MockTest {
  parent: {project: () => {name: string}};
  annotations: {type: string; description?: string}[];
  results: {status: JourneyOutcome; attachments: MockAttachment[]}[];
}

const env = {
  PLAYWRIGHT_PERF_GIT_SHA: 'a'.repeat(40),
  PLAYWRIGHT_PERF_ENVIRONMENT: 'staging',
  PLAYWRIGHT_PERF_TARGET: 'tbb',
  PLAYWRIGHT_PERF_BASE_URL: 'https://tctalent-test.org/admin-portal/',
};

function journey(id = 'candidate-search', status: JourneyOutcome = 'passed'): MockTest {
  const payload = {
    id, expectedRepetitions: 3, runs: [1, 2, 3].map(repetition => ({
      repetition, durationMs: 10 * repetition, apiTimings: [], httpFailures: [], incompleteApiTimings: [],
    })),
  };
  return {
    parent: {project: () => ({name: 'chromium'})},
    annotations: [{type: JOURNEY_ANNOTATION, description: JSON.stringify({id, expectedRepetitions: 3})}],
    results: [{status, attachments: [{name: JOURNEY_ATTACHMENT, contentType: 'application/json',
      body: Buffer.from(JSON.stringify(payload))}]}],
  };
}

async function fixture(t: TestContext, tests: MockTest[]) {
  const directory = await mkdtemp(join(tmpdir(), 'tc-performance-result-'));
  const original = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(async () => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(directory, {recursive: true, force: true});
  });
  const reporter = new Reporter();
  // These mocks implement only the reporter properties used by the exporter.
  const config = {projects: [{name: 'chromium', outputDir: directory}]};
  const suite = {allTests: () => tests};
  reporter.onBegin(config as unknown as FullConfig, suite as unknown as Suite);
  const file = join(directory, 'performance-result.json');
  return {reporter, file, directory, read: async () => JSON.parse(await readFile(file, 'utf8')) as PerformanceResult};
}

test('writes one consolidated result and ignores warm-up test data', async t => {
  const warmup = {...journey('warmup'), parent: {project: () => ({name: 'warmup'})}};
  const f = await fixture(t, [warmup, journey(), journey('jobs'), journey('candidate-details'), journey('saved-search')]);
  assert.equal(await f.reporter.onEnd({status: 'passed'}), undefined);
  const result = await f.read();
  assert.equal(result.status, 'SUCCESS');
  assert.deepEqual(result.journeys.map(j => j.id), ['candidate-search', 'jobs', 'candidate-details', 'saved-search']);
  assert.equal(result.journeys[0].medianDurationMs, 20);
  await assert.rejects(access(`${f.file}.tmp`));
});

test('collects file-backed attachments', async t => {
  const item = journey();
  const f = await fixture(t, [item]);
  const attachment = item.results[0].attachments[0];
  attachment.path = join(f.directory, 'attachment.json');
  assert.ok(attachment.body);
  await writeFile(attachment.path, attachment.body);
  delete attachment.body;
  await f.reporter.onEnd({status: 'passed'});
  assert.equal((await f.read()).status, 'SUCCESS');
});

test('missing measurements fail the command rather than appearing successful', async t => {
  const item = journey();
  item.results[0].attachments = [];
  const f = await fixture(t, [item]);
  assert.deepEqual(await f.reporter.onEnd({status: 'passed'}), {status: 'failed'});
  assert.equal((await f.read()).status, 'INCOMPLETE');
});

test('a failed warm-up or test retains a non-success report', async t => {
  const skipped = journey();
  skipped.results = [];
  const f = await fixture(t, [skipped]);
  await f.reporter.onEnd({status: 'failed'});
  const report = await f.read();
  assert.equal(report.status, 'FAILED');
  assert.equal(report.journeys[0].status, 'INCOMPLETE');
});

test('an unregistered selected test cannot silently disappear', async t => {
  const item = journey();
  item.annotations = [];
  const f = await fixture(t, [item]);
  await writeFile(f.file, '{"status":"SUCCESS"}');
  assert.deepEqual(await f.reporter.onEnd({status: 'passed'}), {status: 'failed'});
  await assert.rejects(access(f.file));
});

test('duplicate attachments and malformed JSON are not trusted', async t => {
  const duplicate = journey();
  duplicate.results[0].attachments.push(duplicate.results[0].attachments[0]);
  const malformed = journey('jobs');
  malformed.results[0].attachments[0].body = Buffer.from('{');
  const f = await fixture(t, [duplicate, malformed]);
  assert.deepEqual(await f.reporter.onEnd({status: 'passed'}), {status: 'failed'});
  assert.deepEqual((await f.read()).journeys.map(j => j.issue), ['INVALID_RESULT', 'INVALID_RESULT']);
});

test('duplicate journey IDs invalidate the report', async t => {
  const f = await fixture(t, [journey(), journey()]);
  assert.deepEqual(await f.reporter.onEnd({status: 'passed'}), {status: 'failed'});
  await assert.rejects(access(f.file));
});
