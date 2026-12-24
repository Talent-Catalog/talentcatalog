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
 * Defines the shared data structures used to record performance measurements.
 * Each measured run contains its repetition number, total journey duration,
 * individual API request timings, HTTP or network failures, and incomplete timings.
 * These types keep the journey tests and result processing consistent.
 * A null duration represents a journey that did not complete its measurement.
 */

export type ApiTiming = {
  method: string;
  path: string;
  status: number;
  durationMs: number;
};

export type HttpFailure = {
  method: string;
  path: string;
  status?: number;
  error?: string;
};

export type IncompleteApiTiming = {
  method: string;
  path: string;
  reason: 'still-pending' | 'timing-unavailable';
};

export type MeasuredRun = {
  repetition: number;
  durationMs: number | null;
  apiTimings: ApiTiming[];
  httpFailures: HttpFailure[];
  incompleteApiTimings: IncompleteApiTiming[];
};
