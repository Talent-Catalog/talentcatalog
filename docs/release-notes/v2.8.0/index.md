---
title: V2.8.0 - 8 Jan 27
description: What's new in this release
permalink: v280
sass:
  style: compressed
---

This is a foundations release. Talent Catalog has moved to its new home on Open Pathway Collective
infrastructure without any downtime, our security and compliance are substantially stronger, and
the whole platform now runs on current, supported technology. Day-to-day changes are smaller, but
this release gives us a solid base for what comes next.

# New Features

<div class="card-container">

  <a href="./v280/opc_infrastructure" class="card">
    <img src="release-notes/v2.8.0/images/OpcInfrastructure.png" alt="A New Home on OPC Infrastructure" class="card-image">
    <div class="card-body">
      <div class="card-title">A New Home on OPC Infrastructure</div>
      <div class="card-description">
        Talent Catalog now runs entirely on Open Pathway Collective's own cloud infrastructure,
        including its database and supporting services. The move happened without downtime, and
        the address is still tctalent.org, so there's nothing you need to change.
      </div>
      <div class="card-footer">
        <button class="btn btn-sm">Learn more</button>
      </div>
    </div>
  </a>

  <a href="./v280/security_and_compliance" class="card">
    <img src="release-notes/v2.8.0/images/SecurityCompliance.png" alt="Stronger Security and Compliance" class="card-image">
    <div class="card-body">
      <div class="card-title">Stronger Security and Compliance</div>
      <div class="card-description">
        Our compliance score has risen by 30 percentage points to 70%. Behind that number are
        better monitoring and alerting, tighter control of who can access our systems, and a
        clear-out of known vulnerabilities in the software we depend on.
      </div>
      <div class="card-footer">
        <button class="btn btn-sm">Learn more</button>
      </div>
    </div>
  </a>

</div>

<div class="card-container">

  <a href="./v280/platform_modernisation" class="card">
    <img src="release-notes/v2.8.0/images/PlatformModernisation.png" alt="A Modernised Platform" class="card-image">
    <div class="card-body">
      <div class="card-title">A Modernised Platform</div>
      <div class="card-description">
        All three portals have moved to Angular 22 and the server to Spring Boot 4, with modern
        testing tools and a large clear-out of unused code and dependencies. Current, supported
        technology keeps Talent Catalog fast and secure, and easier to work on.
      </div>
      <div class="card-footer">
        <button class="btn btn-sm">Learn more</button>
      </div>
    </div>
  </a>

  <a href="./v280/performance_regression_testing" class="card">
    <img src="release-notes/v2.8.0/images/PerformanceRegressionTesting.png" alt="Performance Regression Testing" class="card-image">
    <div class="card-body">
      <div class="card-title">Performance Regression Testing</div>
      <div class="card-description">
        Every change we make is now automatically checked for speed before it reaches you. We 
        time the pages you use most, such as candidate search, jobs and saved searches, and keep 
        a record of how fast they normally are, so we can catch any slowdown early.
      </div>
      <div class="card-footer">
        <button class="btn btn-sm">Learn more</button>
      </div>
    </div>
  </a>

</div>

# General Improvements

* AI matching and match explanations now work without a job. Saved searches keep their own
  matching requirements, and lists pick up the requirements of the search they were saved from.
* Searches and lists for the same job share its requirements, and refinements you make while
  searching aren't overwritten when the job description changes. If you've edited the
  requirements, a message prompts you to run or save the search to see updated explanations.
* Want a quick overview of the Global Refugee Network? Watch this
  [short demo video](https://www.youtube.com/watch?v=DwlGMrMnw_0).

# UI / UX Enhancements

* In AI matching, a search linked to a job now shows **Linked to job** with the job's name. On an
  unsaved search, a new ✕ button unlinks the job, and the search keeps its requirements.
* The admin portal's loading indicator is now lighter and sharper.

# Performance Improvements

* Each staging deployment now measures how quickly key admin journeys run, building a baseline
  that will help us spot slowdowns before they reach you. See
  [Performance Regression Testing](./v280/performance_regression_testing).

# Security Updates

* Our compliance score has risen to 70%, with stronger monitoring, access controls and dependency
  hygiene. See [Stronger Security and Compliance](./v280/security_and_compliance).
* CloudWatch alarms now cover the load balancer, database and Lambda functions, with email
  notifications so the team hears about problems quickly.
* Security fixes in third-party dependencies, including all critical and high Dependabot alerts.

# Bug Fixes

* Safari: the jobs search no longer refreshes while you type keywords.
* Safari: checkboxes now display correctly in the admin and candidate portals.
* Downloading a generated CV as PDF or Word no longer fails with an error when the CV contains
  formatting such as non-breaking spaces or line breaks. (Released as a hotfix on 6 Nov.)
* Uploading files to Salesforce now sends a valid content-type header.

# Data Improvements

* Moldova has been added to the country list.

# Developer Notes

**Upgrade note:**

* Three Flyway migrations (V2_33–V2_35) run automatically: Moldova, a renamed Spring Batch
  sequence (required by Spring Batch 6), and an advanced `language_level_id_seq`.
* Spring Boot 4 and V2_34 must deploy together. Rolling back to Spring Boot 3 means reversing the
  sequence rename by hand.
* Delete the Redis `users::*` keys during deployment: Spring Boot 4 can't read users cached by
  Spring Boot 3.
* The ECS task now reads its configuration from SSM Parameter Store at startup. Run
  `terraform apply` first so every parameter in `local.ssm_parameters` exists; parameters added by
  hand are no longer picked up.
* The legacy TBB S3 credentials are controlled by `enable_legacy_s3_credentials` and will be
  removed once data migration finishes.

Full details are in the
[Spring Boot 4 migration report](https://github.com/Talent-Catalog/talentcatalog/blob/staging/docs/reports/TC-1189-spring-boot-4-migration-report.md).

## Test Coverage

* Admin, candidate and public portal unit tests have moved from Karma/Jasmine to Vitest, with a
  [migration guide](https://github.com/Talent-Catalog/talentcatalog/blob/staging/docs/developer/testing/karma-jasmine-to-vitest.md).
* New integration tests for ShedLock-protected scheduled jobs.
* A token compatibility test makes sure sign-in tokens stay valid across jjwt upgrades.
* The API JSON compatibility test is re-enabled in CI, with a timezone-dependent failure fixed.

## Code Refactoring

* A broad clean-up: unused dependencies removed (including Google Cloud Storage,
  `thymeleaf-extras-springsecurity6` and obsolete Angular packages), obsolete code removed
  (including the `SavedListLink` entity), and batch job stop and restart logic removed.
* `@Valid` moved onto container type arguments, removing HV000271 warnings, and Angular NG01354
  form warnings eliminated.
* Font Awesome usage aligned across the admin and candidate portals.
* LanguageLevel now has its own ID sequence.
* Front-end tooling moved from `dependencies` to `devDependencies`.
* For the framework and tooling upgrades, see [A Modernised Platform](./v280/platform_modernisation).

## Continuous Integration & Deployment

* Each staging deployment now verifies that the expected Git commit is running, before and after
  performance measurements.
* Staging validation now waits for staging to settle after deployment, and concurrent staging
  deployments are prevented while validation runs.
* Staging performance checks run after each deployment and are serialised, so runs never overlap.
  See [Performance Regression Testing](./v280/performance_regression_testing).

## Cloud Enhancements

* Production services and the database have migrated to the OPC AWS account. The main, API and
  skills services continue to be served at `tctalent.org`, `api.tctalent.org` and `skills.tctalent.org`.
* SSM parameters are injected into the ECS task by reference, with the process for adding a
  parameter documented in the Terraform configuration.
* A secured S3 bucket (encrypted, versioned, private and HTTPS-only) now holds staging
  performance history.

## New Tools and Standards

* [ADR 007](https://github.com/Talent-Catalog/talentcatalog/blob/staging/docs/decisions/007-security-issue-tracking.md):
  security issue tracking, with priorities and SLAs aligned with our Operations Security Policy.
* [ADR 008](https://github.com/Talent-Catalog/talentcatalog/blob/staging/docs/decisions/008-documentation-structure.md):
  a structured approach to documentation. Everything now lives under `docs/`: release notes in
  `release-notes/` (the only part published to GitHub Pages), contributor guides in `developer/`,
  architecture decision records in `decisions/`, operational procedures in `ops/`, and one-off
  reports in `reports/`. The [release notes index](./release_notes) now lists each release's
  features as one-line links.
* [ADR 009](https://github.com/Talent-Catalog/talentcatalog/blob/staging/docs/decisions/009-security-scanning-tools.md):
  standardising our approach to static code and dependency security scanning.
* [ADR 002 addenda](https://github.com/Talent-Catalog/talentcatalog/blob/staging/docs/decisions/002-vanta-aws-terraform.md):
  CloudWatch alarms and SNS notifications for production resources, IAM password policy, and TBB 
  account decommissioning.

# What's Next

Looking ahead to v2.9.0, we're working on:

- **Verify+ pilot**, now agreed with UNHCR's technology and protection directors, bringing
  [refugee ID card scanning](./v260/refugee_id_card_scanning) to GRN candidates.
- **OAuth sign-in** with major identity providers.
- **GRN admin portal readiness**, preparing the admin portal for the Global Refugee Network.
- **The TC Redesign Programme**, focusing on the search experience and performance.
- **Pushing past 85% compliance**, on the way to full audit readiness.

---

Thank you for using Talent Catalog! Your feedback and support are invaluable to us. If you encounter
any issues or have suggestions for improvement, please don't hesitate to [contact us](mailto:support@talentcatalog.net) or
[open an issue on GitHub](https://github.com/Talent-Catalog/talentcatalog/issues).

*[Access the latest version](https://tctalent.org/admin-portal/login)*
