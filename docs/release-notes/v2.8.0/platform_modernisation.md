---
permalink: v280/platform_modernisation.html
title: A Modernised Platform
description: Every part of Talent Catalog now runs on current, supported technology
sass:
  style: compressed
---

# A Modernised Platform

<div class="card-image-container">
    <img class="card-image"
         src="../release-notes/v2.8.0/images/PlatformModernisation.png"
         alt="Fully upgraded. Ready for what's next. The admin, candidate and public portals on
              Angular 22, the server on Spring Boot 4 and jjwt 0.13, and tests and tooling on
              Vitest, Playwright and Sass modules. Retired: Angular 17, Spring Boot 3, Karma and
              Protractor."
    >
</div>

Every part of Talent Catalog, from the three portals to the server, now runs on current,
supported technology that keeps receiving security fixes. It's also easier for contributors to
work on.

<div class="card-image-container">
    <img class="card-image"
         src="../release-notes/v2.8.0/images/PlatformVersionUpgrades.png"
         alt="Version upgrades: Angular 17.3 to 22.2, TypeScript 5.2 to 6.0, Spring Boot 3.5 to 4.1,
              Karma to Vitest, Protractor to Playwright, Sass @import to Sass modules, jjwt 0.11 to
              0.13. The Java 17 runtime is unchanged."
    >
</div>

## 🅰️ Angular, All Three Portals

**Angular 17.3 → 22.2, TypeScript 5.2 → 6.0**

The admin, candidate and public portals have moved from the no longer supported Angular 17.3 to 
22.2. We upgraded them one portal and one major version at a time, testing at every step. Alongside
Angular, the libraries the portals depend on were brought up to matching versions, and obsolete
tooling was removed.

The upgrade also removed the known security vulnerabilities in the Angular framework and its build
tools. See the
[Angular upgrade report](https://github.com/Talent-Catalog/talentcatalog/blob/staging/docs/reports/TC-1579-final-angular-upgrade-report.md).

## 🍃 Spring Boot

**Spring Boot 3.5.13 → 4.1.2, via the final 3.x release (3.5.16)**

The Talent Catalog server has moved to Spring Boot 4, the current major version, which brings with
it new major versions of Spring Framework, Spring Security, Spring Batch and Hibernate. We first
moved to the final Spring Boot 3 release and removed the known blockers, giving the move to
version 4 a stable starting point.

The migration was checked carefully at each stage, with new regression tests comparing behaviour
before and after, and a rehearsed deployment and rollback. The runtime is unchanged: the server
still runs on Java 17. See the
[Spring Boot 4 migration report](https://github.com/Talent-Catalog/talentcatalog/blob/staging/docs/reports/TC-1189-spring-boot-4-migration-report.md).

## 🧪 Unit Tests: Karma/Jasmine → Vitest

**Karma 6.4 → Vitest 5.1**

Karma, the test runner the portals used for their unit tests, is deprecated. The unit tests for all
three portals now run on Vitest, a modern, actively maintained test runner, and keep the coverage
reporting they had before. A migration guide explains what changed and how to write and run tests
now. See the
[Karma/Jasmine to Vitest guide](https://github.com/Talent-Catalog/talentcatalog/blob/staging/docs/developer/testing/karma-jasmine-to-vitest.md).

## 🎭 End-to-End Tests: Protractor Retired

**Protractor 7 (deprecated) removed; Playwright is the standard**

Protractor, the end-to-end testing tool originally set up in all three portals, has been
deprecated for some time. It has now been removed. Playwright is our standard for end-to-end
testing: the candidate portal already uses it, and the old admin portal scenarios will be
rebuilt in Playwright. See the
[Protractor to Playwright guide](https://github.com/Talent-Catalog/talentcatalog/blob/staging/docs/developer/testing/legacy-protractor-to-playwright.md).

## 🎨 Sass Modules

**Deprecated `@import` rules → Sass modules**

The portals' stylesheets used deprecated Sass `@import` rules. These have been replaced with Sass
modules, so builds won't break when Dart Sass 3.0 arrives. The portals look exactly the same.

## 🔑 Sign-In Tokens (jjwt)

**jjwt 0.11.2 → 0.13.0**

jjwt is the library that creates and checks the tokens that keep you signed in. It has been
upgraded to its current version. A new token compatibility test checks that tokens stay valid
across the upgrade, so nobody is unexpectedly signed out.

## 🧹 Housekeeping

Alongside the upgrades, we've cleared out a good deal of clutter: dependencies that were no longer
used, obsolete code, and batch job stop and restart logic that was no longer needed. We've also
removed a batch of build-time warnings, aligned how icons are used across the portals, and moved
front-end build tools out of the portals' production dependencies. Less code means less to
maintain, and less that can go wrong.
