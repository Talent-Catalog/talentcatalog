# ADR 008: Documentation Structure — One Home for Docs, Pages for Release Notes Only

**Date:** 2026-12-01
**Status:** Accepted
**Issue:** [TC-1639](https://linear.app/open-pathway-collective/issue/TC-1639) (GitHub #4020)

## Context

Documentation in the `talentcatalog` repository has grown without an agreed structure.
As of commit `5b59590` (28 November 2026) it lives in these places:

1. **`/docs`** (320 files). This folder is the source of the public GitHub Pages site at
   `talent-catalog.github.io/talentcatalog` (Jekyll, Cayman theme, custom `_layouts/`).
   It holds:
   - Release notes: `release_notes.md` plus one page per release from v2.1.0 to v2.7.0
     (11 pages), all at the root of `/docs`.
   - Per-release feature pages in 11 folders, `v210/` to `v270/` (56 Markdown files).
   - Release images in `assets/images/v210/` to `assets/images/v270/` (about 230 files),
     plus 3 loose images in `assets/images/`.
   - Architecture decision records in `decisions/` (ADRs 001 to 007), with
     `decisions/assets/`.
   - An ops runbook, `ops/translation_patch_import.md`, with data files in `ops/patches/`.
   - Testing guides in `testing/` (`karma-jasmine-to-vitest.md`,
     `legacy-protractor-to-playwright.md`).
2. **Other `docs/` folders:**
   - `server/docs/`: `TC-1189-spring-boot-4-migration-report.md` and
     `candidate-matching-query-plan.md`.
   - `ui/docs/`: `TC-1579-final-angular-upgrade-report.md`.
   - `ui/candidate-portal/docs/verify-plus/`: a README and QR code images. Despite the
     folder name these are **test fixtures**, used by the decoder unit tests (served
     through the `testing` configuration in `angular.json`), the Playwright fixtures and
     the `scripts/verify-plus/` tools.
3. **Root files:** `README.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `AGENTS.md`,
   `CLAUDE.md` and `LICENSE`.
4. **Module READMEs:** the three `ui/*-portal/` apps, `performance-tests/` (with two
   further performance write-ups under `playwright/`) and each of the five
   `infra/aws/terraform/*` environments.
5. **In-source READMEs:** eight under `server/src`, describing the packages or scripts
   they sit beside.
6. **Issue templates** in `.github/ISSUE_TEMPLATE/`.

This causes several problems:

- **Two audiences in one published site.** Release notes are for Talent Catalog users.
  ADRs, runbooks and testing guides are for contributors. Everything in `/docs` is
  published to Pages, so contributor material appears on a user-facing site, where its
  relative links to source files don't work.
- **Releases are scattered.** One release is spread across a root page, a `vXXX/` folder
  and an `assets/images/vXXX/` folder.
- **No obvious place for new docs.** Engineering reports have ended up in three different
  `docs/` folders, and there is no index of what exists.
- **Broken links go unnoticed.** For example, ADR 002's links to `infra/aws/terraform/...`
  resolve relative to `docs/decisions/` and are broken today.

## Decision

1. **`/docs` is the single home for standalone documentation.** Documentation that is
   not about one specific piece of code lives under `/docs`. The other `docs/` folders
   (`server/docs/`, `ui/docs/`) are removed.
2. **Code-adjacent documentation stays beside the code.** Root files, module READMEs,
   in-source READMEs and issue templates stay where they are. GitHub shows them when
   browsing the relevant folder, and tooling expects root files at the root. They are
   made discoverable through an index rather than moved.
3. **Test fixtures are not documentation.** `ui/candidate-portal/docs/verify-plus/` stays
   where it is, because tests, build configuration and scripts depend on its path. Any
   rename to a fixtures folder is a separate code change with its own ticket.
4. **Only release notes are published to GitHub Pages.** All other folders under `/docs`
   are listed in `exclude:` in `docs/_config.yml`. They remain readable on GitHub, where
   their links to source files work.
5. **Existing public URLs are preserved.** Every release-note and feature page keeps its
   current URL by setting `permalink:` front matter, so moving a file does not move its
   URL. Releases from v2.3.0 onward already do this. The v2.1.0 to v2.2.x pages and all
   feature pages get permalinks matching their current URLs.
6. **Target structure:**

   ```
   docs/
   ├── index.md                  Pages landing page (new)
   ├── _config.yml               exclude: developer, decisions, ops, reports
   ├── _layouts/
   ├── assets/
   │   ├── css/
   │   └── images/               site-wide images only
   │
   ├── release-notes/            published on Pages
   │   ├── index.md              ← release_notes.md
   │   ├── v2.7.0/
   │   │   ├── index.md          ← release_notes_v2_7_0.md (permalink kept)
   │   │   ├── *.md              ← v270/*.md (permalinks kept)
   │   │   └── images/           ← assets/images/v270/
   │   └── … one folder per release, v2.1.0 to v2.7.0
   │
   ├── developer/                GitHub only
   │   ├── README.md             index of developer docs, module READMEs and in-source READMEs
   │   └── testing/              ← docs/testing/
   │
   ├── decisions/                GitHub only; ADR numbering unchanged
   │   ├── README.md             index: number, title, status, date (new)
   │   ├── 000-template.md       template for new ADRs (new)
   │   ├── 001-… to 008-…
   │   └── assets/
   │
   ├── ops/                      GitHub only
   │   ├── translation-patch-import.md
   │   └── patches/
   │
   └── reports/                  GitHub only; one-off engineering reports and analyses
       ├── TC-1189-spring-boot-4-migration-report.md   ← server/docs/
       ├── TC-1579-final-angular-upgrade-report.md     ← ui/docs/
       └── candidate-matching-query-plan.md            ← server/docs/
   ```

7. **Placement rules for new documentation:**
   - Release-facing content for users goes in `release-notes/<version>/`.
   - A decision that changes how we build or run Talent Catalog is an ADR in
     `decisions/`, using the template.
   - A step-by-step operational procedure goes in `ops/`.
   - A guide for contributors goes in `developer/`.
   - A one-off report, migration write-up or analysis goes in `reports/`, named with
     its Linear issue key where there is one.
   - Documentation about one specific package, module or script is a README beside it.
   - New files use lowercase kebab-case names. Existing published files are not renamed
     beyond the moves above.
8. **Links and URLs are checked locally before and after the migration.** Whoever does
   the migration runs the same checks twice: on `main` before any file is moved, and on
   the finished branch. Both sets of results are attached to the PR description. Each
   run has three parts:
   - `lychee --offline` over all Markdown in the repository, checking links as GitHub
     shows them.
   - A local Jekyll build of `docs/` with `--baseurl /talentcatalog`, then
     `lychee --offline` over the built HTML. Absolute links to
     `https://talent-catalog.github.io/talentcatalog` are remapped to the local build,
     so links between releases are checked against the new site rather than the live one.
   - A sorted list of every page in the built site.

   The "before" results are a baseline of existing broken links. The "after" results
   must contain no new broken links. The "after" page list must contain every
   release-note and feature page URL from the "before" list, which is what proves the
   permalinks preserved them; only pages from the folders excluded from Pages may drop
   out. lychee alone cannot show this, because it checks links that exist, not URLs
   that nothing links to.
9. **Indexes point to everything.** The root `README.md` gets a short Documentation
   section linking to `docs/developer/README.md` and `docs/decisions/README.md`, and
   `AGENTS.md` is updated with the new locations.

## Reasoning

### Separating by audience

The main problem is that user documentation and contributor documentation share one
published site. Splitting `/docs` into `release-notes/` and contributor folders, and
publishing only the first, gives users a focused site and keeps contributor docs on
GitHub, where they are read and where their links to source code resolve. The repository
is public, so excluding contributor docs from Pages is about audience, not secrecy.

### One folder per release

Keeping a release's notes, feature pages and images together means a release can be
written, reviewed and moved as a unit, and image paths become short relative paths
(`images/…`) rather than climbs into a shared asset tree.

### Permalinks instead of redirects

Release-note URLs have been shared with users and appear as absolute links in the
v2.6.0 and v2.7.0 pages. Jekyll's `permalink:` front matter sets a page's URL
independently of its file location, so files can move without any URL changing and
without adding the `jekyll-redirect-from` plugin or redirect stub pages.

### Leaving code-adjacent docs in place

A README beside the code it describes is found by the people working on that code and is
more likely to be updated when the code changes. Moving it to `/docs` would separate it
from its code for no gain. An index gives the overview without the move.

### Checking dependencies before moving

The verify-plus folder showed that a `docs/` folder can be a dependency of code. Before
this proposal, every file to be moved was checked for references from code, build
configuration, CI and tests. The only references found are Markdown links, listed under
Consequences.

## Consequences

- **Links to update in the migration:**
  - `docs/testing/karma-jasmine-to-vitest.md` links to the TC-1579 report at its old
    path, and has 11 relative links to source files, workflows and `codecov.yml` that
    gain one `../` when the guide moves to `developer/testing/`.
  - Image links in every release-note and feature page change to the new
    `images/` paths.
- **Fixes included in the migration:**
  - ADR 002's three `infra/aws/terraform/...` links become `../../infra/aws/terraform/...`.
  - The verify-plus README's note that its files "are not referenced by application code
    or automated tests" is corrected.
- **Pages build:** the landing page changes from none to `docs/index.md`. Contributor
  folders disappear from the published site, which removes their pages' current URLs.
  These pages were not intended for users, and their content stays on GitHub.
- **Known exception: release-note image paths don't render on GitHub.** Release-note and
  feature pages keep their pre-migration URLs via `permalink:`, which stay flat
  (`/v270`, `/v270/match_explanations`) even though the files move into
  `release-notes/v2.7.0/`. Their image paths are therefore written relative to that old,
  flat URL (for example `../release-notes/v2.7.0/images/…` from a feature page), which is
  correct on the published site but does not resolve when the Markdown is viewed directly
  on GitHub. This is accepted because release notes are read on the published site, not on
  GitHub, and is scoped to `docs/release-notes/` only.
- **Ongoing:** new documentation has a defined place, and the ADR and developer indexes
  must be kept up to date when documents are added.
- **Follow-up ticket:** rename `ui/candidate-portal/docs/verify-plus/` to a fixtures
  folder, updating `angular.json`, the decoder spec, both Playwright helpers and the
  three `scripts/verify-plus/` tools.
- **Possible follow-up: a permanent link check.** The checks in decision 8 are a one-off
  for the migration. A GitHub Actions workflow using `lycheeverse/lychee-action` could
  run the offline Markdown check on every PR that changes `.md` files, catching broken
  links like ADR 002's when they are introduced. This is ongoing CI tooling rather than
  part of the migration, so it is proposed separately rather than decided here.

## Alternatives Considered

- **Leave the files where they are and add an index.** Cheapest, but contributor docs
  would stay on the public site and reports would keep landing in scattered folders.
- **Move all documentation, including READMEs, into `/docs`.** Gives one place for
  everything, but separates code-specific docs from their code and breaks GitHub's
  folder READMEs.
- **A documentation tool (MkDocs, Docusaurus) or a separate docs repository.** More
  capable, but adds tooling and a second place to maintain for a small set of documents.
  Can be revisited if the docs grow substantially.
- **Redirects with `jekyll-redirect-from`.** Would also preserve URLs, but adds a plugin
  and redirect entries where permalinks achieve the same with no extra moving parts.
- **Publish everything to Pages, with sections.** Keeps one site, but contributor pages
  have links that only work on GitHub and are not useful to users.

## Resolutions

1. **Release folder naming:** release folders are named `v2.7.0/`, `v2.6.0/` and so on, matching
   version numbers. Permalinks keep existing URLs unchanged.
2. **`reports/` structure:** `reports/` stays flat for now, and can be split further (for example
   `reports/migrations/`) if and when it grows.
