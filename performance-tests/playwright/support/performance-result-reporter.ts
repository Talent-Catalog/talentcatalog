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
 * Custom Playwright reporter that exports a single standard performance result.
 * Collects journey declarations and their latest test attempt attachments when
 * the Chromium performance suite finishes, then builds the validated report.
 * Writes performance-result.json using a temporary file so interrupted writes
 * cannot leave a partial report. Missing or invalid measurements prevent a
 * successful result, even when the Playwright tests themselves passed.
 * The output is used by the later history and comparison steps in CI.
 */

import type {FullConfig, FullResult, Reporter, Suite, TestCase} from '@playwright/test/reporter';
import {mkdir, readFile, rm, writeFile, rename} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {
  JOURNEY_ANNOTATION, JOURNEY_ATTACHMENT, buildPerformanceResult, readMetadata,
} from './performance-result';
import type {JourneyEntry} from './performance-result';

/** Playwright custom reporter, enabled only by the dedicated result config. */
export default class PerformanceResultReporter implements Reporter {
  private outputFile: string | undefined;
  private tests: TestCase[] = [];

  /**
   * Records the selected Chromium tests and result file location before execution.
   * This allows missing or skipped journeys to be included in the final report.
   */
  onBegin(config: FullConfig, suite: Suite): void {
    const project = config.projects.find(project => project.name === 'chromium');
    if (!project) throw new Error('Performance result reporter requires the chromium project');
    this.outputFile = join(project.outputDir, 'performance-result.json');
    this.tests = suite.allTests().filter(test => test.parent.project()?.name === 'chromium');
  }

  /**
   * Collects the latest journey attachments and writes a complete validated result file.
   * Fails the reporter if the output is invalid or a passed suite has incomplete measurements.
   */
  async onEnd(result: Pick<FullResult, 'status'>): Promise<{status: FullResult['status']} | void> {
    let temporaryFile: string | undefined;
    try {
      if (!this.outputFile) throw new Error('Performance result reporter was not initialized');
      await rm(this.outputFile, {force: true});
      const metadata = readMetadata(process.env);
      const entries = await Promise.all(this.tests.map(async (test): Promise<JourneyEntry> => {
        const annotations = test.annotations.filter(item => item.type === JOURNEY_ANNOTATION);
        // An unregistered selected journey must not silently disappear from the result.
        if (annotations.length !== 1 || !annotations[0].description) {
          throw new Error('A selected journey requires exactly one performance annotation');
        }
        const {id, expectedRepetitions} = JSON.parse(annotations[0].description) as {
          id: string; expectedRepetitions: number;
        };
        const attempt = test.results[test.results.length - 1];
        const attachments = attempt?.attachments.filter(item => item.name === JOURNEY_ATTACHMENT) ?? [];
        let payload: unknown;
        let invalidAttachment = attachments.length > 1;
        if (attachments.length === 1) {
          try {
            const attachment = attachments[0];
            if (attachment.contentType !== 'application/json') throw new Error('Invalid content type');
            const json = attachment.body?.toString('utf8') ??
                (attachment.path ? await readFile(attachment.path, 'utf8') : '');
            payload = JSON.parse(json);
          } catch {
            invalidAttachment = true;
          }
        }
        return {id, expectedRepetitions, outcome: attempt?.status, payload, invalidAttachment};
      }));
      const report = buildPerformanceResult(metadata, entries, result.status, new Date().toISOString());
      await mkdir(dirname(this.outputFile), {recursive: true});
      // Publish a complete file only; an interrupted write must not leave truncated JSON.
      temporaryFile = `${this.outputFile}.tmp`;
      await writeFile(temporaryFile, JSON.stringify(report, null, 2) + '\n');
      await rename(temporaryFile, this.outputFile);
      temporaryFile = undefined;
      if (report.status !== 'SUCCESS' && result.status === 'passed') {
        console.error('[performance-result] Measurements are incomplete; see performance-result.json.');
        return {status: 'failed'};
      }
    } catch {
      console.error('[performance-result] Could not export a valid result. Check metadata and journey declarations.');
      return {status: 'failed'};
    } finally {
      if (temporaryFile) await rm(temporaryFile, {force: true}).catch(() => {});
    }
  }
}
