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

import type {TestInfo} from '@playwright/test';
import type {MeasuredRun} from './measurement-types';
import {JOURNEY_ANNOTATION, JOURNEY_ATTACHMENT, normalizePayload} from './performance-result';

/** Declare expected measurements even when a test is skipped by a failed warm-up. */
export function performanceJourney(id: string, expectedRepetitions: number) {
  return {type: JOURNEY_ANNOTATION, description: JSON.stringify({id, expectedRepetitions})};
}

/** Keep existing exploratory runs and individual diagnostic JSON unchanged. */
export async function attachJourneyResult(
    testInfo: TestInfo, id: string, expectedRepetitions: number, runs: MeasuredRun[]
): Promise<void> {
  if (testInfo.config.metadata.standardPerformanceResult !== true) return;
  let payload: unknown;
  try {
    payload = normalizePayload({id, expectedRepetitions, runs}, id, expectedRepetitions);
  } catch {
    // Do not hide the original journey failure or attach unsafe input.
    // The reporter rejects this marker and preserves the legacy diagnostic export.
    payload = {id, expectedRepetitions, invalid: true};
  }
  await testInfo.attach(JOURNEY_ATTACHMENT, {
    body: JSON.stringify(payload),
    contentType: 'application/json',
  });
}
