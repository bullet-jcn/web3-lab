# Bullet Portfolio migration checkpoint

## Product and collaboration boundary

- Keep this repository. The product scope is an external-wallet EVM DApp: connection/reconnection,
  asset reads, SIWE, ordinary ETH/ERC-20 transfers, and accurate transaction tracking/recovery.
- The user owns business decisions, architecture trade-offs, acceptance criteria, and learning.
  Codex implements agreed changes, explains important boundaries, reviews, and verifies the result.
  Do not assign routine file creation as the user's learning goal.
- Migrate one business module at a time. Do not expand batch, Permit2, AI, swaps, bridges, or DeFi.
- Discuss the core design before implementing a business module. Record actual verification and
  limitations; existing code or mocked tests alone do not prove a working funds flow.

## Git baseline

- Starting commit: `d2119f6` on `feature/multi-chain-data-layer`.
- The starting branch was two commits ahead of its remote tracking branch. Do not assume `main`
  includes the existing work; do not overwrite/rebase/merge/push the baseline without a concrete task.
- This bounded layout change uses `feat/portfolio-shell`, branched from the starting commit.
- No release tag existed at the start. “V1/V2” currently names product iterations, not released versions.
- Prefer small feature branches and reviewed changes. Tags identify accepted release commits. Add
  release/maintenance branches only when the delivery process needs parallel stabilization/support.
- Existing untracked PRODUCT_SPEC.md and PRODUCTION_ROADMAP.md are outside this change.

## Route and runtime decisions

- `/` continues to serve the existing workbench while the new product lives under `/portfolio`.
- New routes: `/portfolio`, `/portfolio/send`, `/portfolio/activity`.
- Root `app/layout.tsx` and `app/providers.tsx` remain the common runtime/provider boundary.
- `app/portfolio/layout.tsx`, page components, and PortfolioShell are Server Components.
  PortfolioNav is a small Client Component for usePathname; ThemeToggle reuses the existing client UI.
- No duplicate WagmiProvider/QueryClientProvider, wallet state store, or new backend is introduced.
- Use Grid for the desktop sidebar/content relationship and Flexbox for rows and vertical flow.
  Small screens use a top navigation. Avoid viewport-fixed content heights and page-wide overflow.

## Batch 1: product shell

Implemented: shared sidebar/header/footer, route-aware navigation, three page entries, responsive
layout, accessible navigation/focus, scoped metadata, and links to the working legacy entry.

This batch deliberately does not connect new asset reads, signing, transfer execution, or activity
storage. The UI states unavailability; balances are not fabricated, no connected wallet is invented,
and test assets have no displayed USD valuation. The Sepolia badge identifies the workspace's test
environment, not the currently connected wallet's chain.

Verification checkpoint (2026-11-18): initial browser verification was interrupted by the Next security
nudge. After checking the advisories, pinned Next/eslint-config-next were patched to 16.4.6.
Full ESLint, TypeScript, 452 tests (two real-service integration cases skipped), and a Webpack
production build passed. The standalone artifact passed three routes/titles, client-navigation layout
retention, dark/light theme controls, 390px and 320px widths on all three routes, and the legacy
homepage; no page script errors occurred. A same-segment metadata title-template assumption was fixed.

The production dependency audit still fails on the new picomatch high advisory, with no patched version
listed at verification time. No exception or gate reduction was added; see DEPENDENCY_SECURITY.md.
This is not a deployment or funds-flow acceptance. Temporary test servers were stopped. The user's
already-running development server on port 3000 was left running.

User steering: the development document and interactive design were reviewed and the user approved
continuing. P0 is accepted and P1 local shell checks are complete. See BULLET_PORTFOLIO_DEVELOPMENT.md
and BULLET_PORTFOLIO_DESIGN.md. Commit only the scoped changes; no push, merge, release tag or deployment
is part of this batch.

## Next bounded module

Global wallet entry: agree on connection readiness, reconnecting, disconnect, account/chain changes,
then reuse and adapt the existing wallet logic. Migrate SIWE as a separate sub-batch, preserving its
independent session boundary rather than mixing both identity flows in one change.
Subsequent modules: asset overview; Send intent/preflight/submission; receipt/recovery/activity.

Known core gaps remain tracked from the read-only audit: explicit account/chain binding, simulation
completion gating, reverted receipt vs observation errors, and browser-storage failure/expiry.
