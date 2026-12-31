---
permalink: v280/performance_regression_testing.html
title: Performance Regression Testing
description: Measuring key journeys on every staging deployment, to catch slowdowns early
sass:
  style: compressed
---

# Performance Regression Testing

<div class="card-image-container">
    <img class="card-image"
         src="../release-notes/v2.8.0/images/PerformanceRegressionTesting.png"
         alt="Every change. Measured for performance. Journey timings plotted run by run against a
              baseline band from healthy runs, for four key journeys: candidate search, jobs,
              candidate details and saved searches."
    >
</div>

In [v2.7.0](../v270) we started a project to catch performance problems before they reach you.
That work is now in place: every time a new version is deployed to our staging environment, it is
checked, measured and recorded automatically.

## 🎯 The Goal

A change that makes Talent Catalog slower doesn't always show up in ordinary testing. It might only
affect one screen, or only appear with real volumes of data. The aim is simple: catch slowdowns on
staging, where they're harmless, before they reach production.

## 🔄 How It Works on Every Staging Deployment

<div class="card-image-container">
    <img class="card-image"
         src="../release-notes/v2.8.0/images/PerformancePipeline.png"
         alt="Six steps on every staging deployment: settle, check version, warm up, measure four
              journeys, record healthy runs, and update the baseline from the median of the last
              five healthy runs. Next: compare each run with the baseline automatically."
    >
</div>

1. **Wait for staging to settle.** Measuring starts only once the deployment has settled, and no
   other staging deployment can start until it finishes.
2. **Check the version.** Confirm staging is running the version just deployed, before and after
   measuring.
3. **Warm up.** Sign in and open candidate search and jobs, so measurements reflect normal use.
4. **Measure four key journeys.** Playwright times **candidate search**, **jobs**, **candidate
   details** and **saved searches**, three runs each, using the median.
5. **Record the results.** Runs where every journey completed without errors are saved to secure,
   encrypted performance history.
6. **Update the baseline.** Each journey's baseline is the median of its five most recent healthy
   runs.

## ⚙️ Under the Hood

- Results never include candidate data. Request details are reduced to timings, status codes and
  generic paths, with any IDs replaced by a placeholder.
- The history is kept in its own storage bucket, which is private, encrypted, versioned and only
  reachable over secure connections. The test pipeline can add new results and update the
  baseline, but never overwrite existing results.
- The standard result format is documented in the
  [performance result README](https://github.com/Talent-Catalog/talentcatalog/blob/staging/performance-tests/result-schema/README.md).

## 🚀 What's Next

Next, each run will be compared against the baseline automatically, flagging any release that has
become noticeably slower.
