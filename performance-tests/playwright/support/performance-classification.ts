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
 * Defines reporting-only staging performance classifications.
 * A slowdown must exceed both the percentage and millisecond thresholds for
 * its severity, so percentage changes in very short journeys do not cause noise.
 */

export type PerformanceClassification = 'PASS' | 'WARNING' | 'REGRESSION';

export type ClassificationThresholds = Readonly<{
  warning: Readonly<{percentage: number; milliseconds: number}>;
  regression: Readonly<{percentage: number; milliseconds: number}>;
}>;

// Initial values; adjust using confirmed healthy staging measurements.
export const DEFAULT_THRESHOLDS: ClassificationThresholds = {
  warning: {percentage: 10, milliseconds: 100},
  regression: {percentage: 25, milliseconds: 500},
};

/**
 * Rejects invalid or inverted thresholds rather than issuing misleading statuses.
 * Both regression limits must be at least as high as the corresponding warning limits.
 */
export function validateClassificationThresholds(thresholds: ClassificationThresholds): void {
  const {warning, regression} = thresholds;
  if (![warning.percentage, warning.milliseconds, regression.percentage, regression.milliseconds]
      .every(value => Number.isFinite(value) && value >= 0)) {
    throw new Error('Performance classification thresholds must be finite non-negative numbers');
  }
  if (regression.percentage < warning.percentage || regression.milliseconds < warning.milliseconds) {
    throw new Error('Regression thresholds must be greater than or equal to warning thresholds');
  }
}

/**
 * Reads optional environment overrides. Unset or blank GitHub Actions variables
 * use the defaults; invalid non-blank values are configuration errors.
 */
export function readClassificationThresholds(env: NodeJS.ProcessEnv): ClassificationThresholds {
  function read(name: string, fallback: number): number {
    const value = env[name]?.trim();
    if (!value) return fallback;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) {
      throw new Error(`Invalid performance classification threshold: ${name}`);
    }
    return number;
  }

  const thresholds = {
    warning: {
      percentage: read('PLAYWRIGHT_PERF_WARNING_PERCENT', DEFAULT_THRESHOLDS.warning.percentage),
      milliseconds: read('PLAYWRIGHT_PERF_WARNING_MS', DEFAULT_THRESHOLDS.warning.milliseconds),
    },
    regression: {
      percentage: read('PLAYWRIGHT_PERF_REGRESSION_PERCENT', DEFAULT_THRESHOLDS.regression.percentage),
      milliseconds: read('PLAYWRIGHT_PERF_REGRESSION_MS', DEFAULT_THRESHOLDS.regression.milliseconds),
    },
  };
  validateClassificationThresholds(thresholds);
  return thresholds;
}

/**
 * Checks regression first, then warning, using unrounded signed slowdowns.
 * A null or non-finite difference means the journey cannot be classified.
 */
export function classifyChange(differenceMs: number | null, percentageDifference: number | null,
    thresholds: ClassificationThresholds): PerformanceClassification | null {
  if (differenceMs === null || percentageDifference === null ||
      !Number.isFinite(differenceMs) || !Number.isFinite(percentageDifference)) {
    return null;
  }
  if (differenceMs > thresholds.regression.milliseconds &&
      percentageDifference > thresholds.regression.percentage) return 'REGRESSION';
  if (differenceMs > thresholds.warning.milliseconds &&
      percentageDifference > thresholds.warning.percentage) return 'WARNING';
  return 'PASS';
}
