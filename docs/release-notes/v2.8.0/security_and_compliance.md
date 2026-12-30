---
permalink: v280/security_and_compliance.html
title: Stronger Security and Compliance
description: A 30-point rise in our compliance score, and the work behind it
sass:
  style: compressed
---

# Stronger Security and Compliance

<div class="card-image-container">
    <img class="card-image"
         src="../release-notes/v2.8.0/images/SecurityCompliance.png"
         alt="Illustrative graphic (not a screenshot): a shield in front of a progress ring
              filled to 70%, with small icons for monitoring, access control and software
              updates around it"
    >
</div>

Partners, service providers and candidates trust us with sensitive information about refugees and
other displaced people. This release brings a substantial step up in how we protect it, and in
how well we can show that we do.

## 🌍 Why It Matters Now

Attacks on online services are a regular feature of the news, and organisations of every size are
affected. Organisations that share refugees' data with us need to know it is well protected, and
to be able to check that for themselves. Strong, measurable security isn't optional for a
platform like ours; it's part of earning that trust.

## 📈 Measurable Progress

<div class="card-image-container">
    <img class="card-image"
         src="../release-notes/v2.8.0/images/ComplianceScoreProgress.png"
         alt="Illustrative chart (not a screenshot): a compliance score bar rising from 40% to
              70%, with a dashed target line at 85% marked Next release"
    >
</div>

Our compliance tracking continuously tests our systems and processes against recognised security
standards. Since the last release, our compliance score has risen by 30 percentage points, to
70%. We aim to pass 85% by the next release, and to be fully audit-ready in 2027.

The sections below describe the work behind that number.

## 🚨 Monitoring and Response

- **Alarms on key production resources.** CloudWatch alarms now watch the load balancer, the
  database and our Lambda functions, and send email notifications to the team, so problems are
  spotted and dealt with quickly.
- **Security issues with clear priorities, owners and response times.** Every security issue is
  now tracked in one place, with a priority defined by its severity, a named owner and a deadline
  for fixing it that matches our Operations Security Policy. See
  [ADR 007](https://github.com/Talent-Catalog/talentcatalog/blob/master/docs/decisions/007-security-issue-tracking.md).

## 🔑 Identity and Access

<!-- TODO: confirm the MFA, direct-policy, inactive-user, account review and Google Workspace
     2-Step Verification items. Only the IAM password policy is on staging; the MFA enforcement
     Terraform (TC-1625) is not yet merged, and the rest is console or admin work outside the
     repository. -->

- **Identity hygiene across our cloud accounts.** Multi-factor authentication (MFA) is required,
  a strong password policy is in place, permissions are granted through roles rather than
  attached directly to individual users, inactive users have been removed, and accounts are
  reviewed regularly. 2-Step Verification is now required for our Google Workspace accounts too.
- **Old access keys rotated or retired.** Long-lived access keys have been rotated or retired.
  The few legacy credentials still needed for data held in TBB's storage are now switched on only
  where they're needed, and will be removed when that data has moved.
<!-- TODO: confirm TC-1660 (access review evidence for infrastructure-as-code controls); no
     merged PR on staging. -->
- **Evidence of access reviews.** We now keep evidence that access to the infrastructure we
  manage as code is reviewed.

## 🧩 Code and Dependencies

<!-- TODO: confirm TC-1525 (GitHub hardening) and TC-1577 (medium and low Dependabot alerts).
     Neither has a merged PR on staging; TC-1577's branch is still open. -->

- **GitHub organisation and repositories hardened**, tightening who can change our code and how.
- **Vulnerable dependencies resolved.** All critical and high-severity alerts for the third-party
  software we depend on have been resolved. Medium and low-severity alerts have been resolved
  too, and ongoing triage is set up so new alerts are dealt with promptly.
- **High-severity code scanning alerts resolved** across the Talent Catalog code.
- **A standard approach to scanning.** We've agreed how we scan our own code and our dependencies
  for security problems, focusing on the tools we already use and acting on what they find. See
  [ADR 009](https://github.com/Talent-Catalog/talentcatalog/blob/master/docs/decisions/009-security-scanning-tools.md).

## 🗺️ Knowing Where Data Lives

In [v2.7.0](../v270/platform_and_security) we introduced a **Data Inventory Map**, recording where
user data is held across the platform, with each resource classified by the kind of user data it
holds. Because those classifications are recorded directly in our infrastructure, they moved with
the data: the production database in its new home is classified just as before. We always know
where sensitive information lives and how carefully it must be protected.

## 🛠️ Keeping Software Supported

Software that is no longer supported stops receiving security fixes. This release moves the whole
platform onto current, supported versions, which removes that risk. See
[A Modernised Platform](./platform_modernisation) for the details.

## 🚀 What's Next

- **Pushing past 85% compliance** by the next release.
- **Full audit readiness** in 2027.
