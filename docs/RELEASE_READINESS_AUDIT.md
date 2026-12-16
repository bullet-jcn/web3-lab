# Release Readiness Audit · historical prototype

For the current v1 candidate, see [Portfolio review evidence](PORTFOLIO_MIGRATION.md) and
[dependency policy](DEPENDENCY_SECURITY.md). The prototype entries below are historical.

This document separates repository evidence from evidence that only a real wallet or deployment
environment can produce. A checked repository capability is not a claim that the corresponding cloud
or onchain exercise has happened.

## Audit baseline

- Audited branch: `feature/multi-chain-data-layer`.
- Milestones 1–4 have local implementation and automated-test evidence recorded in
  `docs/LEARNING_PROGRESS.md`. The first Milestone 5 local release-verification batch is complete.
- The remote `main` branch does not yet contain the complete Milestone 1–4 work.
- No trusted production URL, DNS/TLS result, protected-environment approval, or Vercel/project binding
  is recorded in this repository.

## Evidence matrix

| Release concern | Repository evidence | External evidence still required | Release status |
| --- | --- | --- | --- |
| Unit and component behavior | Vitest and Testing Library suites | None for the covered deterministic cases | Ready locally |
| Route boundaries | Route tests cover schemas, origin protection, authentication, health and failure mapping | Running HTTP checks in the deployed runtime | Ready locally |
| Browser critical path | Playwright release smoke covers the production server, product shell, wallet-selection disclosure, public risk/support navigation and liveness | Real wallet prompts and deployed-browser smoke | Ready locally after CI passes |
| PostgreSQL and Redis | Migrations, repositories and opt-in integration suite; CI declares disposable services | Successful remote CI run and staging migration evidence | Awaiting remote evidence |
| Dependency and secret scanning | Versioned GitHub workflows and local policy-aware audit commands; one exact Zod advisory exception expires on 2026-12-04 | Upstream WalletConnect/Reown compatibility update plus successful GitHub Actions, Dependency Review and Gitleaks runs | Ready locally with a time-bounded exception |
| Container artifact | Multi-stage Dockerfile and Next standalone output | Image build, registry digest, vulnerability scan and runtime smoke | Awaiting container runtime |
| Wallet interoperability | Injected/WalletConnect states and failure behavior have component coverage | Injected, WalletConnect and hardware-wallet manual matrix | Awaiting wallet evidence |
| EIP-5792 atomic execution | Capability and lifecycle reducers have deterministic tests | Real capable wallet batch ID, status and onchain result | Awaiting wallet evidence |
| Testnet write path | Review, simulation, broadcast and receipt state machines have automated coverage | At least one supported testnet transaction Hash and Receipt tied to a release | Awaiting pilot |
| Observability | Redacted structured logs, OpenTelemetry setup, health endpoints and alert rules | Collector ingestion, dashboard visibility and delivered alert incident | Awaiting platform evidence |
| Backup and rollback | Restore-evidence parser, runbook, immutable release identity and rollback procedure | Isolated restore drill and previous image digest traffic rollback | Awaiting platform evidence |
| Public operating boundary | Privacy, terms, risk and support pages; release preflight requires operator/contact | Legal review and a monitored real support address | Awaiting operator evidence |

## Blocking sequence

1. Merge or push the release candidate so remote CI can produce reproducible evidence.
2. Complete and review the architecture/data-flow and threat-model documents; resolve any high-severity
   finding before a write pilot.
3. Build and retain an immutable container image digest, then deploy Preview with real environment
   configuration.
4. Run the wallet compatibility matrix and one complete Sepolia write flow without recording signatures,
   private material or raw sensitive payloads.
5. Promote the same candidate through Staging readiness, migration, RPC fallback, observability, alert
   delivery, rollback and restore exercises.
6. Run a restricted mainnet read-only pilot before enabling any controlled mainnet write path.

## Local release-candidate evidence

- Next.js 16.4.3 Webpack production build completes and produces a standalone server artifact.
- The standalone artifact passes three Chromium release-smoke scenarios: liveness evidence, the
  non-custodial wallet boundary, and public risk/support navigation.
- TypeScript, ESLint and 452 deterministic tests pass; two opt-in PostgreSQL/Redis integration tests
  remain explicitly skipped when their real services are absent.
- Production and full dependency audits reject every unlisted advisory at their configured severity.
  The only accepted root advisory is `GHSA-mrhx-c7xc-m3w5` in transitive Zod 3. The exception is
  owned, explained and expires on 2026-12-04; forcing Zod 4 or npm's suggested WalletConnect downgrade
  is not API-compatible with the installed upstream wallet stack.
- The build retains one Viem warning caused by its public `viem/chains` aggregate export scanning the
  unused Tempo implementation. Viem exposes no supported per-chain import path, so the repository does
  not depend on an internal package path merely to hide the warning.

## Claims allowed today

The project may be described as a production-oriented MVP with local release engineering controls and
explicit external verification gaps. It must not yet be described as production-grade, audited, proven
with every wallet type, or successfully operated in production.
