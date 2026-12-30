---
title: V2.8.0 - 8 Jan 27
description: What's new in this release
permalink: v280
sass:
  style: compressed
---

This is a foundations release. Talent Catalog has moved to its new home on Open Pathway Collective
infrastructure without any downtime, our security and compliance are substantially stronger, and
the whole platform now runs on current, supported technology. The changes you'll see day to day
are smaller, but useful, and they give us a solid base for what comes next.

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
        Every staging deployment now checks that the right version is live, then times four key
        journeys through the admin portal. Results from healthy runs are stored securely and
        build a performance baseline, so slowdowns can be caught before they reach production.
      </div>
      <div class="card-footer">
        <button class="btn btn-sm">Learn more</button>
      </div>
    </div>
  </a>

</div>

# UI / UX Enhancements

* In AI matching, the "Autopopulated from job" note under the requirements is now labelled
  **Linked to job**, followed by the job's ID and name, so it's clearer that the search is linked
  to that job.
* On an unsaved search, a new **Unlink job** button (✕) next to the **Linked to job** note
  removes the job from the search. The search keeps its requirements as its own copy, so any
  later edits no longer change the job's matching requirements.
* The loading indicator in the admin portal now uses a lightweight vector version of the Talent
  Catalog logo instead of an image file, so it's smaller to download and stays sharp at any size.

# General Improvements

* AI matching and match explanations no longer need a job. Saved searches keep their own AI
  matching requirements and get match explanations without a job attached, and lists pick up the
  matching context of the search or list their candidates came from, so explanations work there
  too.
* All searches and lists for one job share that job's requirements. Refinements you make while
  searching are kept, and later edits to the job description don't overwrite them.
* If you've changed the requirements but haven't yet run (or, for a named search, saved) the
  search, a message now explains that you need to do so before seeing match explanations for the
  new requirements. If an explanation fails to generate, a **Try again** button appears.
* Want a quick overview of the Global Refugee Network? Watch this
  [short demo video](GRN_VIDEO_LINK_TBD).

# Data Improvements

* Moldova has been added to the country list, so it can now be selected wherever a country is
  chosen, including country of residence.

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

* Safari: the jobs search no longer keeps refreshing, and interrupting your typing, while you edit
  keywords.
* Safari: checkboxes now display correctly in the admin and candidate portals.
* Downloading a generated CV as PDF or Word no longer fails with an error when the CV contains
  formatting such as non-breaking spaces or line breaks. (Released as a hotfix on 6 Nov.)
* Uploading files to Salesforce now sends a valid content-type header.

# Developer Notes

**Upgrade note:** this release ships 3 new Flyway migrations (V2_33–V2_35), which run
automatically: the Moldova country entry, a renamed Spring Batch job sequence
(`batch_job_seq` → `batch_job_instance_seq`, required by Spring Batch 6), and advancing
`language_level_id_seq` past existing IDs so LanguageLevel can use its own ID sequence. The
minimum runtime is unchanged (Java 17), but the application now runs on Spring Boot 4.1.2.
Spring Boot 4 and V2_34 must be deployed together: rolling back to a Spring Boot 3 build needs
the sequence rename reversed by hand. During deployment, delete the Redis `users::*` keys, since
Spring Boot 4 can't read users cached by Spring Boot 3. The ECS task now reads its configuration
from SSM Parameter Store as container `secrets` (`valueFrom`), resolved when the task starts.
Every parameter listed in `local.ssm_parameters` in `infra/aws/terraform/computing.tf` must exist
under `/<app>/<env>/` before deploying: these are created by `terraform apply` from each
environment's `main.tf` and `secrets.auto.tfvars`, so apply Terraform first. Parameters added by
hand under that path are no longer picked up. Two are conditional: `AWS_CREDENTIALS_ACCESSKEY`
and `AWS_CREDENTIALS_SECRETKEY` only exist when `enable_legacy_s3_credentials = true` (the
default; `false` in GRN prod), and `S3_CANDIDATE_FILES_BUCKET` only when
`cloudfront_enable = true`. The legacy TBB S3 credentials are kept only until data migration
finishes. Full details are in the
[Spring Boot 4 migration report](https://github.com/Talent-Catalog/talentcatalog/blob/master/docs/reports/TC-1189-spring-boot-4-migration-report.md).

## Test Coverage

* Admin, candidate and public portal unit tests have moved from Karma/Jasmine to Vitest, with a
  [migration guide](https://github.com/Talent-Catalog/talentcatalog/blob/master/docs/developer/testing/karma-jasmine-to-vitest.md).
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
  skills services are now served at `tctalent.org`, `api.tctalent.org` and `skills.tctalent.org`,
  with matching changes in tc-api and tc-skills-extraction-service.
* SSM parameters are injected into the ECS task by reference, with the process for adding a
  parameter documented in the Terraform configuration.
* A secured S3 bucket (encrypted, versioned, private and HTTPS-only) now holds staging
  performance history.

## New Tools and Standards

* [ADR 007](https://github.com/Talent-Catalog/talentcatalog/blob/master/docs/decisions/007-security-issue-tracking.md):
  security issue tracking, with priorities and SLAs aligned with the Operations Security Policy.
* [ADR 008](https://github.com/Talent-Catalog/talentcatalog/blob/master/docs/decisions/008-documentation-structure.md):
  a structured approach to documentation. Everything now lives under `docs/`: release notes in
  `release-notes/` (the only part published to GitHub Pages), contributor guides in `developer/`,
  architecture decision records in `decisions/`, operational procedures in `ops/`, and one-off
  reports in `reports/`. The [release notes index](./release_notes) now lists each release's
  features as one-line links.
* [ADR 009](https://github.com/Talent-Catalog/talentcatalog/blob/master/docs/decisions/009-security-scanning-tools.md):
  standardising our approach to static code and dependency scanning.
* [ADR 002 addenda](https://github.com/Talent-Catalog/talentcatalog/blob/master/docs/decisions/002-vanta-aws-terraform.md):
  CloudWatch alarms and SNS notifications for production resources, and the IAM password policy
  with TBB account decommissioning.

# What's Next

Looking ahead to v2.9.0, we're working on:

- **OAuth sign-in** with major identity providers.
- **GRN admin portal readiness**, preparing the admin portal for the Global Refugee Network.
- **The TC Redesign Programme**.
- **Pushing past 85% compliance**, on the way to full audit readiness.

---

Thank you for using Talent Catalog! Your feedback and support are invaluable to us. If you encounter
any issues or have suggestions for improvement, please don't hesitate to [contact us](mailto:support@talentcatalog.net) or
[open an issue on GitHub](https://github.com/Talent-Catalog/talentcatalog/issues).

*[Access the latest version](https://tctalent.org/admin-portal/login)*
