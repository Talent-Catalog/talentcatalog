# ADR 009: Security Scanning Tools — Not Adopting Checkov or Semgrep

**Date:** 2026-12-02
**Status:** Proposed

## Context

TC-1344 proposed adding two scanners to GitHub Actions:

- **Checkov**, to scan Terraform for insecure cloud configuration (missing encryption, public resources, risky AWS settings) at pull request time.
- **Semgrep**, to scan the Java/Spring Boot backend and Angular/TypeScript frontends for insecure code patterns.

The issue required that any adopted tool feed into Vanta.

Since TC-1344 was raised, two things already cover most of that ground:

- **Vanta** continuously tests the deployed AWS resources in all three connected accounts (OPC prod, OPC staging, TBB prod) for the same classes of problem Checkov looks for. Failing tests are tracked as issues in the Vanta Security and Compliance Remediation project.
- **GitHub code scanning (CodeQL)** scans our source code for insecure patterns, and **Dependabot** scans our dependencies. Dependabot alerts already feed Vanta's vulnerability tests.

## Decision

We will not adopt Checkov or Semgrep.

- Infrastructure misconfiguration is detected by Vanta's tests on deployed AWS resources.
- Insecure code patterns are detected by GitHub code scanning (CodeQL).
- Vulnerable dependencies are detected by Dependabot.

## Reasoning

### Checkov overlaps with Vanta, at a different point in time

Checkov checks Terraform code before deployment; Vanta checks the resources after deployment. Both catch the same kinds of issue. For a small team that already acts on Vanta's findings, Checkov's only addition would be catching those issues a few hours earlier, during code review.

Checkov also cannot see resources that are not in Terraform. The legacy TBB prod resources are console-managed (ADR 002), so part of our estate would sit outside its view, while Vanta covers all of it.

### Semgrep duplicates GitHub code scanning

Semgrep and CodeQL are the same kind of tool: static analysis of our own source code. Running both would mostly produce duplicate findings to triage, with no new category of coverage. Dependabot already covers third-party dependencies.

### Fewer tools to maintain

Each scanner adds rules to tune, false positives to triage and a pipeline step to keep working. Concentrating on the tools we already use, and acting on their findings, gives better coverage for the effort available.

## Consequences

- This decision only holds if the remaining tools are used properly:
  - GitHub code scanning must be enabled for every language in every repository: Java and TypeScript in `talentcatalog` and `tc-api`, and Python in `tc-skills-extraction-service`.
  - CodeQL findings must be triaged and fixed like any other security issue under ADR 007. The existing backlog is tracked in TC-1246 (high severity) and TC-1247 (medium severity).
- Infrastructure misconfigurations will be found after deployment rather than at pull request time. Vanta's tests and the remediation project are how those are caught and fixed.
- Revisit Checkov if the amount of Terraform grows significantly, if more of the estate moves under Terraform, or if misconfigurations reach production often enough that earlier detection would clearly pay off.
- Revisit Semgrep only if CodeQL proves unable to cover a language or framework we depend on.

## Alternatives Considered

| Option | Outcome |
|---|---|
| Adopt both Checkov and Semgrep, as proposed in TC-1344 | Rejected: overlaps with Vanta and CodeQL, adding triage and maintenance without a new category of coverage |
| Adopt Checkov only | Not adopted for now: earlier detection is useful but marginal while Vanta covers deployed resources and part of the estate is not in Terraform. To be revisited (see Consequences) |
| Adopt Semgrep only | Rejected: duplicates GitHub code scanning |
| Use Aikido or another all-in-one scanner | Rejected separately: Aikido is being decommissioned (TC-1519), and its free tier does not feed Vanta |
