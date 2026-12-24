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
 * Prepares standard performance result collection before Playwright starts.
 * Removes the previous performance-result.json and any temporary result file
 * so CI cannot accidentally reuse measurements from an earlier deployment.
 * Checks that the required staging metadata and deployment SHA are valid.
 * Leaves other test diagnostics untouched and fails preparation if metadata
 * validation or file cleanup fails.
 */

import {rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {readMetadata} from './performance-result';

// Clear the previous canonical result before Playwright starts, including when
// configuration or metadata validation fails. Do not remove other diagnostics.
try {
  const output = resolve(__dirname, '../test-results/performance-result.json');
  rmSync(output, {force: true});
  rmSync(`${output}.tmp`, {force: true});
  readMetadata(process.env);
} catch (error) {
  console.error(`[performance-result] ${error instanceof Error ? error.message : 'Unknown preparation error'}`);
  process.exitCode = 1;
}
