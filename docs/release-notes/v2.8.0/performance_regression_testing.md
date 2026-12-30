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
         alt="Illustrative graphic (not a screenshot): a stopwatch over a simple line chart of
              page timings, with a steady baseline band and each new measurement plotted
              against it"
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
         alt="Illustrative flow diagram (not a screenshot): six steps from left to right: Deploy
              to staging, Check version, Warm up, Measure four journeys, Save healthy results,
              Update baseline"
    >
</div>

1. **Wait for staging to settle.** After a deployment, staging is given time to settle before
   anything is measured, and no other staging deployment can start until validation has finished,
   so measurements never overlap with a deployment.
2. **Check the right version is running.** Staging is asked which version of the code it's
   running, and the check stops if that isn't the version that was just deployed. The same check
   runs again after measuring, so results can only ever be recorded against the right version.
3. **Warm up.** A warm-up step signs in and opens candidate search and jobs first, so the
   measurements reflect normal use rather than a system that has just started.
4. **Measure four key journeys.** Automated browser tests (using Playwright) time four journeys
   that recruitment and partner staff use every day: **candidate search**, **jobs**,
   **candidate details** and **saved searches**. Each journey is run three times, and the middle
   (median) time is used, so one slow or fast run doesn't skew the result.
5. **Record the results.** Results are recorded in a standard format, including how long each
   journey took and how long the server took to respond. A run is only saved to our performance
   history if every journey completed with no errors. That history is kept in secure,
   encrypted storage.
6. **Update the baseline.** A baseline is calculated for each journey from the five most recent
   healthy runs, again using the middle value. Until five healthy runs have been saved, the
   baseline is shown as still being collected.

## ⚙️ Under the Hood

- Results never include candidate data. Request details are reduced to timings, status codes and
  generic paths, with any IDs replaced by a placeholder.
- The history is kept in its own storage bucket, which is private, encrypted, versioned and only
  reachable over secure connections. The test pipeline can add new results, but never overwrite
  existing ones, and can update the baseline.
- The standard result format is documented in the
  [performance result README](https://github.com/Talent-Catalog/talentcatalog/blob/master/performance-tests/result-schema/README.md).

## 🚀 What's Next

The pipeline now measures and records every staging deployment, and builds a baseline from healthy
runs. The next step is to compare each new run against that baseline automatically, flagging a
release that has become noticeably slower, so that only runs confirmed as healthy are added to
the baseline.
