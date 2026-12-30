# Developer Documentation

An index of documentation for people working on the Talent Catalog codebase. This folder is not
published to GitHub Pages; it's read on GitHub.

## In this folder

- [Karma/Jasmine to Vitest migration](testing/karma-jasmine-to-vitest.md) — TC-1610, moving the
  Angular portals' unit tests off Karma/Jasmine onto Vitest.
- [Legacy Protractor to Playwright migration](testing/legacy-protractor-to-playwright.md)
- [Server integration test database](testing/server-integration-test-database.md) — TC-1599,
  how integration tests share one database per test run, and how to write tests for it.

## Module READMEs

Documentation about one specific package, module or script lives as a README beside it rather
than here. See [ADR 008](../decisions/008-documentation-structure.md).

### UI portals

- [`ui/admin-portal/`](../../ui/admin-portal/README.md)
- [`ui/candidate-portal/`](../../ui/candidate-portal/README.md)
- [`ui/public-portal/`](../../ui/public-portal/README.md)

### Performance tests

- [`performance-tests/`](../../performance-tests/README.md) — overview of the performance-testing
  project.
- [`performance-tests/result-schema/`](../../performance-tests/result-schema/README.md) — the
  standard staging performance result contract.
- [`performance-tests/playwright/JOBS-PERFORMANCE.md`](../../performance-tests/playwright/JOBS-PERFORMANCE.md)
  — the Jobs performance journey.
- [`performance-tests/playwright/CANDIDATE-DETAILS-SAVED-SEARCH-PERFORMANCE.md`](../../performance-tests/playwright/CANDIDATE-DETAILS-SAVED-SEARCH-PERFORMANCE.md)
  — the Candidate Details and Saved Search performance journeys.

### Infrastructure (Terraform)

- [`infra/aws/terraform/grn-prod/`](../../infra/aws/terraform/grn-prod/README.md)
- [`infra/aws/terraform/grn-staging/`](../../infra/aws/terraform/grn-staging/README.md)
- [`infra/aws/terraform/opc-iam/`](../../infra/aws/terraform/opc-iam/README.md)
- [`infra/aws/terraform/opc-prod/`](../../infra/aws/terraform/opc-prod/README.md)
- [`infra/aws/terraform/opc-staging/`](../../infra/aws/terraform/opc-staging/README.md)

### In-source READMEs (`server/src`)

- [`casi/`](../../server/src/main/java/org/tctalent/server/casi/README.md) — CASI (Candidate
  Assistance Services Interface) developer guide.
- [`files/`](../../server/src/main/java/org/tctalent/server/files/README.md) — the files package.
- [`model/db/embedding/`](../../server/src/main/java/org/tctalent/server/model/db/embedding/README.md)
  — vector embedding guide.
- [`repository/db/read/`](../../server/src/main/java/org/tctalent/server/repository/db/read/README.md)
  — caching of candidate data.
- [`service/embedding/dto/`](../../server/src/main/java/org/tctalent/server/service/embedding/dto/README.md)
  — Spring client DTOs for the Python embedding service.
- [`storage/`](../../server/src/main/java/org/tctalent/server/storage/README.md) — the storage
  package.
- [`db/manual-scripts/`](../../server/src/main/resources/db/manual-scripts/README.md) — manual DB
  reference scripts.
- [`eval/chatbot/`](../../server/src/test/java/org/tctalent/server/eval/chatbot/README.md) — the
  chatbot evaluation framework.
