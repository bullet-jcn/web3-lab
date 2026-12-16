# Bullet Portfolio migration checkpoint

## V1 cleanup (2026-12-16)

The current UI keeps balances, transfers, receiving and activity. The approval and Permit2 panels,
calldata and typed-data inspectors, SIWE sign-in and cloud watchlist UI are gone. Their last source
snapshot is `d24df3a`. The account, auth and watchlist API routes remain available.

Removed 29 unused source files and 22 test files, including the separate browser data cleanup test.
Transfer recovery still uses `lib/transferOperationStorage.ts` and its existing storage key.
The older inventories below describe previous revisions.

## v1 review candidate (2026-12-15)

The current branch descends from main at `9ef611c`. Keep main unchanged until review.
Wallet UX corrections (`b37481d`) and the previously reviewed cleanup (`7ea1063`) are committed.
`694f854` retires the Gemini endpoint, SDK, sample UI, its private helpers and alert. Shared
permission checks and the existing auth/account backend remain. No persisted records were migrated.
`d669bf2` reuses the multi-chain balance hook and retires the two obsolete balance views.
`8423345` adds independent transfer history, receipt lookups and narrow-screen coverage.

Local evidence from a fresh install: TypeScript, ESLint, 482 passing Vitest cases, Webpack build,
5 Chromium tests. Two service tests skipped without PostgreSQL and Redis. The test count changed
with the removed demo suites and WalletConnect configuration tests. The v1 interface retains injected wallets and address QR codes. The local Turbopack CSS worker could not bind its port. The Webpack
build retains the viem/ox dynamic import warning. Public read-only probes returned ETH history on
both test networks and USDC on Ethereum Sepolia. No wallet was signed or funded during this review.
The older inventories below are historical snapshots.

## Current v1.0 product scope (2026-12-14)

- Bullet Portfolio v1.0 covers asset lookup, recent onchain transfer history, sending and receiving.
  The current step is short real-wallet acceptance. Portfolio Overview/Assets and Activity follow,
  with transfer security checked during Wallet and release acceptance.
- Follow the existing [development plan and acceptance criteria](BULLET_PORTFOLIO_DEVELOPMENT.md#8-一次一个模块的开发与学习).
  Review product scope, data and implementation before each feature. FlowPay is the separate payments project.
- Reassess cleanup candidates against this roadmap. Unmounted multi-chain/security/auth code may
  still be useful; its old static "unreachable" classification alone does not authorize retirement.

## Conservative cleanup executed (2026-11-22)

User authorized removing confirmed-unused files while keeping uncertain candidates. Rechecked imports,
asset references and unchanged/tracked status before deleting exactly these 12 files:

```text
components/ui/Modal.tsx
components/ui/Section.tsx
components/ui/badge.tsx
components/ui/card.tsx
components/ui/separator.tsx
lib/tokenBalance.ts
lib/tokenBalance.test.ts
public/file.svg
public/globe.svg
public/next.svg
public/vercel.svg
public/window.svg
```

Section only imported the otherwise-unused card primitives; the other removed components had no
runtime importers. resolveTokenBalanceState was used only by its own three tests. The SVGs had no
project references. Keep public/.gitkeep so Docker COPY and standalone preparation work in a fresh
checkout even with no public assets. No package, route, provider, infrastructure or persisted record
was removed. The deleted files can be recovered from Git (pre-cleanup HEAD: 1384e93).

Keep AssetCard, MultiChainBalances and useMultiChainBalance with its tests for the forthcoming
Portfolio design review. Keep the B/C groups below and shared code until Security/auth decisions.
The audit below is the original 2026-11-21 inventory, not a fresh list of files still present.

Post-cleanup checks: 516 unit/component tests passed; 2 real-service integration cases skipped.
TypeScript, ESLint, Webpack production build and 4 Chromium E2E passed. The only removed tests are
the three for the retired balance helper. The static graph now has 34 unreachable source candidates
and 24 paired tests, intentionally preserved for the new roadmap. Existing Viem/Ox build warning
remains. No real wallet transaction, commit or push was performed in this cleanup batch.

## Wallet scope closed (2026-11-21)

- User approved committing the receive flow and closing wallet feature development. The scope below
  is frozen; continue only for concrete bug fixes, learning, or explicitly requested acceptance work.
- Connection/reconnection, account/chain isolation, Sepolia ETH/registered USDC balances and ordinary
  sending, Review, transaction tracking/recovery, and address/QR receiving form the completed code scope.
- Local checks passed: 514 unit/component tests, TypeScript, ESLint, Webpack production build, and
  the relevant Chromium portfolio scenario; 2 real-service integration cases were skipped.
- Real-phone QR scanning, complete real-wallet receiving/sending and replacement/cancellation still
  need acceptance evidence. Do not describe this checkpoint as production/mainnet certification.
- No automatic push, release, new business module, SIWE/cloud restoration, or advanced wallet expansion.

## UI closure corrections (2026-11-21)

- TransferAssetSelect derives the displayed asset from a restored operation while one exists;
  it does not overwrite the separate draft selection. Restored USDC no longer displays disabled ETH.
- Only the wallet dialog caller adds a viewport height limit, internal scrolling and overscroll
  containment. The common dialog component and the already-correct receive dialog are unchanged.
- Overview adds an explicit refresh action using the two existing Query refetch functions. It is
  disabled while either query is fetching; individual errors/retry remain visible. No polling or store.
- Verification: 519 unit/component tests passed; 2 real-service integration cases skipped. TypeScript,
  ESLint, Webpack production build and all 4 Chromium E2E passed. E2E covers changed RPC balances,
  the multi-wallet list at 844x390, and USDC identity after reload. Screenshots inspected; no real sends.

## Cleanup audit (2026-11-21 snapshot; partially executed 2026-11-22)

Scope: current Wallet-connected DApp. Reviewed 216 JS/TS source/test/config files using the installed
TypeScript resolver: imports/re-exports and literal import()/require(), including aliases. All 19 Next
page/layout/route entries, root configuration/instrumentation and non-test scripts were treated as roots.
There were no nonliteral dynamic module imports in this set. Manually checked HTTP calls, public asset
references, CSS imports, peer dependencies, CI, Docker and SQL migration use. This is a static candidate
inventory, not proof that archived business behavior can be discarded without the user's decision.

### A. First cleanup candidate: old UI/balance helpers and default assets

9 source files and 2 associated tests; they form isolated trees or have only test references.

```text
components/ui/AssetCard.tsx
components/ui/Modal.tsx
components/ui/Section.tsx
components/ui/badge.tsx
components/ui/card.tsx
components/ui/separator.tsx
components/wallet/MultiChainBalances.tsx
lib/hooks/useMultiChainBalance.ts
lib/tokenBalance.ts
lib/hooks/useMultiChainBalance.test.tsx
lib/tokenBalance.test.ts
```

5 default public SVGs have no references in application/configuration/scripts or repository docs:

```text
public/file.svg
public/globe.svg
public/next.svg
public/vercel.svg
public/window.svg
```

Current balances use PortfolioBalances, not MultiChainBalances; inputs/preflight perform their own
integer checks, not tokenBalance.ts. Section only consumes the otherwise-unused card primitives.

### B. Deferred frontend candidate: approvals, Permit2 and risk inspectors

22 source files, approximately 2,900 lines including their boundary helpers; none is reachable from
current production roots. Internal cross-references mean they should be removed as a verified group,
not by deleting one file and leaving its importers broken. Keep TransactionExplorerLink.tsx, which is
still imported by the current TransferStatus; never delete the whole components/token directory.

```text
components/token/ApprovalInventory.tsx
components/token/ApprovalRiskDemo.tsx
components/token/CalldataInspector.tsx
components/token/Permit2ApprovalInventory.tsx
components/token/TypedDataInspector.tsx
lib/approvalInventory.ts
lib/approvalRegistry.ts
lib/approvalRevoke.ts
lib/calldataAnalysis.ts
lib/constants.ts
lib/errors.ts
lib/hooks/useWriteChainGuard.ts
lib/pendingApprovalRevokeStorage.ts
lib/pendingPermit2LockdownStorage.ts
lib/pendingTransactionStorage.ts
lib/permit2.ts
lib/permit2Inventory.ts
lib/permit2Lockdown.ts
lib/permit2Registry.ts
lib/riskDecisionStorage.ts
lib/transactionState.ts
lib/typedDataAnalysis.ts
```

Associated tests (20):

```text
components/token/ApprovalInventory.test.tsx
components/token/ApprovalRiskDemo.test.tsx
components/token/CalldataInspector.test.tsx
components/token/Permit2ApprovalInventory.test.tsx
components/token/TypedDataInspector.test.tsx
lib/approvalInventory.test.ts
lib/approvalRegistry.test.ts
lib/approvalRevoke.test.ts
lib/calldataAnalysis.test.ts
lib/errors.test.ts
lib/hooks/useWriteChainGuard.test.tsx
lib/pendingApprovalRevokeStorage.test.ts
lib/pendingPermit2LockdownStorage.test.ts
lib/pendingTransactionStorage.test.ts
lib/permit2Inventory.test.ts
lib/permit2Lockdown.test.ts
lib/permit2Registry.test.ts
lib/riskDecisionStorage.test.ts
lib/transactionState.test.ts
lib/typedDataAnalysis.test.ts
```

These old pending-transaction helpers are not the current transferOperationStorage/transferReceipt
implementation; do not confuse their similar names. The latter remain required, including v1 record
compatibility and the historical storage/Web Lock key protecting old tabs.

### C. Deferred frontend candidate: SIWE and cloud Watchlist UI

9 source files and 3 associated tests, not mounted by current pages:

```text
components/auth/SignInWithEthereum.tsx
components/watchlist/WatchlistPanel.tsx
lib/auth/walletSession.ts
lib/hooks/useDeleteAccount.ts
lib/hooks/useLogout.ts
lib/hooks/useSession.ts
lib/hooks/useSiwe.ts
lib/hooks/useWalletSession.ts
lib/hooks/useWatchlist.ts
components/auth/SignInWithEthereum.test.tsx
lib/auth/walletSession.test.ts
lib/hooks/useDeleteAccount.test.tsx
```

The frontend can be retired separately, but auth/watchlist/account/risk-copilot API route files are
still Next entry points. Removing their UI does not disable these endpoints or remove their server
dependencies. Backend retirement is a separate decision affecting auth/session, Postgres/Redis,
readiness/release checks, operational scripts, CI services and migrations; do not delete these folders
under an "unused frontend" change. request.http is a manual auth request example, not a runtime module.

### D. Partial/shared code to simplify only after retiring its consumers

- lib/assetRegistry.ts must remain for USDC identity/decimals. listSupportedErc20Assets,
  highApprovalThreshold and eip2612Domain are consumed by deferred approval/typed-data modules;
  remove those portions only with their consumers and adjust their tests.
- lib/chains.ts and lib/viemClient.ts remain current dependencies. isWriteChain/ChainBalanceConfig
  only serve the old guard/balance helpers; ACTIVE_CHAINS still serves the Explorer URL builder.
  mainnetClient is also used by the live SIWE backend. Do not delete these files wholesale. The old
  comment about switching one line to production is no longer an accurate description of write guards.
- lib/riskCheck.ts still serves the live risk-copilot API parser/formatter. assessPermissionRisk and
  assessRisk are candidates only after retiring the old frontend; keep the API boundary logic/tests.
- No package was classified as removable merely because no direct TS import was found.
  @walletconnect/ethereum-provider is imported dynamically by Wagmi's configured WalletConnect
  connector; @opentelemetry/api-logs/instrumentation/sdk-logs are @vercel/otel peer dependencies.
  react-dom is framework runtime and tw-animate-css is imported from globals.css. Keep all for now.

### Keep / not part of business cleanup

- Current portfolio, wallet connection, legal/support pages, shared providers and transfer tests.
- Health endpoints, instrumentation, security headers, RPC fallback, CI/security/release workflows,
  ops rules, Docker/Compose, operational scripts and migrations: actual references remain.
- Learning/product/design docs and screenshots: some describe history but are recovery/learning
  evidence. docs/design/portfolio-activity.png is linked from the design document, not an orphan asset.
- User-owned AGENTS.md, .agents, .codex, skills-lock.json and the two untracked product documents.
- .git, local environment files and persisted wallet transaction records are never cleanup targets.
  node_modules/.next/test-results/playwright-report are generated dependencies/artifacts, not dead
  business source; do not clear .next underneath a running development server.

Next step: reevaluate preserved candidates during Portfolio/Security design; do not automatically
continue deleting A/B/C under the obsolete wallet-only scope. Retire backend only if explicitly chosen.
Run type/lint/test/build/E2E after coherent deletions. Preserve Git history instead of copying an archive
tree into app/components/lib, where it would keep adding TypeScript/test maintenance cost.

## Product and collaboration boundary

- Keep this repository. The product scope is an external-wallet EVM DApp: connection/reconnection,
  asset reads, ordinary ETH/ERC-20 transfers, and accurate transaction tracking/recovery.
- Latest approved scope (2026-11-21): overview, wallet entry and Sepolia ETH/USDC balances, plus
  ETH and registered Sepolia USDC preparation, wallet submission, persisted operation records and automatic receipt
  tracking, plus a lightweight receive dialog in the overview. USDC success requires matching Transfer evidence.
  Real-wallet send acceptance is pending; SIWE/cloud features stay deferred.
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
- P1 used `feat/portfolio-shell`, P2 used `feat/portfolio-wallet`; current branch is
  `feat/eth-transfer-preparation` from `36ca945`.
- No release tag existed at the start. “V1/V2” currently names product iterations, not released versions.
- Local annotated tag `checkpoint/wallet-workbench` now points to `d2119f6` for prototype recovery.
  It is not a released v1 tag. No push or merge has been performed.
- Prefer small feature branches and reviewed changes. Tags identify accepted release commits. Add
  release/maintenance branches only when the delivery process needs parallel stabilization/support.
- Existing untracked PRODUCT_SPEC.md and PRODUCTION_ROADMAP.md are outside this change.

## Route and runtime decisions

- `/` now redirects to `/portfolio`; the previous workbench is no longer mounted or linked.
- Current routes: `/portfolio` and `/portfolio/send` (ETH/USDC sending and tracking). Activity remains absent.
- Root `app/layout.tsx` and `app/providers.tsx` remain the common runtime/provider boundary.
- `app/portfolio/layout.tsx`, page components, and PortfolioShell are Server Components.
  PortfolioNav is a small Client Component for two-route highlighting. PortfolioWalletEntry,
  PortfolioBalances and TransferPanel contain interaction/queries; ReceiveDialog displays the current
  verified account with a locally rendered address QR and clipboard feedback; ThemeToggle reuses existing UI.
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

## Batch 2: minimal overview and global wallet (2026-11-19)

Implemented:

- A compact global wallet dialog reuses WalletConnectPanel and the existing root Wagmi/Query providers.
  The current UI exposes browser-injected wallet choices only. WalletConnect expansion is deferred.
- Readiness requires connected status, address, chainId and connector. Cached identities during
  reconnecting cannot expose old balances or enable queries.
- Exactly one asset list reads current-account Sepolia ETH and registered USDC, with explicit query
  account/chain/contract identity, bigint formatting, per-asset errors/retry and truthful zero handling.
- Wrong chains show the actual wallet network and request a switch; no signatures or auth calls.
- Removed homepage workbench mounting, workbench jumps, redundant overview cards and inactive routes.
  Old source, backend routes and saved transaction records are retained; transactions are not yet
  migrated or observable from the new UI.

Verification: full ESLint, TypeScript, 466 unit/component tests and Webpack production build passed;
two real PostgreSQL/Redis integration tests remain skipped. Four Playwright tests passed on the
standalone production artifact, covering rejection, connection, account/chain changes, refresh
restoration, RPC failure/retry, disconnect, no signing/auth calls, legal/support links and 390/320px
overflow checks. The fixture handles Viem's aggregate3 read batching with encoded multicall results.
These are deterministic EIP-1193/EIP-6963 provider and JSON-RPC tests, not actual MetaMask compatibility
or funds-flow evidence. No real signature, transaction or SIWE verification was performed.

User manual acceptance still needed: connect MetaMask, confirm actual account/network and asset
balances, switch account/network, refresh and disconnect. No real-money transfer is part of this batch.
The previous production dependency audit block remains documented in DEPENDENCY_SECURITY.md;
this batch changes no dependencies and does not authorize deployment.

Learning case: Server layout/navigation composes small Client wallet/query components; wallet
permissions are independent from server authentication; persisted connection hints are not readiness;
query identity prevents account leakage; an RPC failure is not a zero balance.

## Next bounded module

ETH preparation/submission and basic manual receipt recovery are implemented. Next review automatic
observation, replacements and unknown-result recovery, plus real-wallet acceptance. Do not automatically add ERC-20 sending, SIWE,
Activity, batch, AI or other business modules.

Known core gaps remain tracked from the read-only audit: explicit account/chain binding, simulation
completion gating, reverted receipt vs observation errors, and browser-storage failure/expiry.

## P3a: ETH transfer preparation and source cleanup (2026-11-19)

User scope: ETH only now; keep reusable ERC-20 parsing/asset definitions for later. Delete the old
mixed workbench and unused transfer additions rather than leave commented UI. Work is on
`feat/eth-transfer-preparation`, based on `36ca945`.

- Added `/portfolio/send` and one compact NativeTransferPanel, reusing the root providers, amount/
  recipient parsers, bigint budget helper and immutable Review factory. Native Review now explicitly
  includes account, chain, gas and maxFeePerGas alongside recipient/value.
- Preview triggers getBalance, estimateGas and estimateFeesPerGas on the Sepolia Public Client.
  This is a user-triggered workflow, not another global state store. No signing/submission API is used.
- Parent state owns the draft. A keyed form owns its preparation: account/chain/connector changes
  discard preparation while retaining the draft. Input changes/unmount invalidate a request counter;
  RPC completion checks the current SDK connection too, rejecting stale results before React catches up.
- Refresh remounts an empty draft/preparation. No stored Review is trusted or automatically reused.
- Removed the 902-line TokenTransferPanel and its old tests, BatchedTransferDemo, EIP-5792 reducer,
  pending-batch storage and their dedicated tests. Removed transfer ENS, clipboard, address-book UI/
  storage/tests and the unused native Max calculation. Other backend/security modules were not changed.
  Existing local browser records are not cleared. Historical source remains under the checkpoint tag.
- Next: ETH wallet submission, then receipt/recovery. The funds flow is not complete in this batch.

Hash/marker design for the next batch: one record changes from awaiting-wallet (request issued,
no reliable hash yet) to submitted (hash saved), then confirmed/reverted after a receipt. When both
marker and hash exist, restore observation of submitted, never re-request a wallet signature.
Observation errors keep the submitted record. These stages are design only in this preparation batch.

Industry references: MetaMask's [send flow](https://support.metamask.com/manage-crypto/move-crypto/send/how-to-send-tokens-from-your-metamask-wallet/),
Viem's [estimateGas](https://viem.sh/docs/actions/public/estimateGas) and
[fee estimation](https://viem.sh/docs/actions/public/estimateFeesPerGas). Preview/confirmation is a
common interaction; the Review type, request counter and component boundary are this project's choices.

Verification: ESLint, TypeScript, 395 unit/component tests and Webpack production build passed;
two real-service integration tests remain skipped. Four Playwright tests passed on the standalone
artifact, including ETH Review creation, insufficient balance, account/chain changes retaining drafts
and dropping Review, refresh discarding draft/Review, no signing/submission/auth requests, and desktop/
390px/320px layout checks. Desktop and mobile screenshots were visually inspected. Browser evidence
uses controlled wallet/RPC fixtures, not a real MetaMask transfer. Test count declined because deleted
feature suites were removed; this does not claim complete funds-flow verification. The existing Viem/
Ox Tempo Webpack warning remains. No dependencies, environment settings or release gates changed.

## P3b: draft navigation, dev stream fix and ETH submission (2026-11-19)

- TransferDraftProvider now lives in the shared Portfolio layout: navigation retains recipient/amount;
  Review stays in the form and is discarded on navigation. Full refresh still discards draft/Review.
- The user's CLOSED stream stack maps to Next 16.4.6 HMR REACT_DEBUG_CHUNK writes/close. Set the
  supported experimental.reactDebugChannel=false to use the normal RSC debug path, preserving HMR.
  Five round trips on the actual local dev server produced no page errors or closed-stream errors.
- ETH Review confirmation now rechecks live identity, balance, gas and fees, then explicitly binds
  account/chainId/connector/to/value/gas/fee caps to sendTransaction. A synchronous lock blocks duplicates.
- Save awaiting-wallet before requesting the wallet. User rejection clears it; ambiguous errors retain
  it. Hash updates the same record to submitted, owned by the original account/chain even after switching
  account or route. Memory is updated before post-send persistence; storage failures remain visible.
- Reload validates the record, restores submitted observation for any saved hash and never resends.
  Manual receipt queries use the original Sepolia client, verify transaction from/to/value, and record
  confirmed/reverted. Missing receipt or RPC failure retains submitted. Explicitly finishing a terminal
  operation permits a new one. No background receipt polling or replacement detection yet.
- Scope limits: one local operation record, no multi-tab concurrency guarantee; unknown results without
  a hash still require wallet-activity checks and are not automatically retried/recovered. Real MetaMask
  acceptance remains outstanding. This is not a claim of a complete production transaction lifecycle.
- Contact backlog: lightweight name/address/network save-and-select after the ETH main flow is stable.
  Selection fills the draft only and requires validation/new Review. No contact UI or cloud auth added.
- Learning: estimateGas estimates gas quantity, estimateFeesPerGas({type:'eip1559'}) returns per-gas
  maxFeePerGas/maxPriorityFeePerGas; gas × maxFeePerGas is a budget, not actual paid fees. Object.freeze
  provides shallow runtime write protection; TypeScript readonly is compile-time only. Our Review
  factory first copies the flat data, then freezes it; it does not persist or keep estimates fresh.
- Validation: full ESLint/TypeScript, 417 unit/component tests and Webpack production build passed;
  two real-service integration tests skipped. Four standalone browser tests passed, including wallet
  rejection, a delayed hash across navigation/account/chain changes, refresh without resubmission,
  draft navigation retention, and manual receipt success. Wallet/RPC fixtures only; no real transaction.
  Existing Viem/Ox Tempo build warning and dependency release gate remain unchanged.

## P4 局部修复：钱包请求后立即刷新（2026-11-19）

- 三步状态：1 ETH 填写/预检与 Review 已接入；2 钱包提交/标记/Hash 已接入；3 回执与
  刷新恢复仍在收尾，本次只修正无 Hash 记录没有出口的缺口，不增加其他业务。
- 改动限定在 useNativeTransferOperation、NativeTransferStatus、NativeTransferPanel。
  从本次钱包活动复制 Hash 后，先查原链交易并核对 from/to/value/hash，再持久化 submitted，
  然后查 Receipt。查询失败或 Receipt 尚未出现时保留 Hash，不重新发起钱包发送。
- 没有 Hash 时，提供显式确认后的本地记录移除。提示先核对/取消钱包待处理请求；
  移除只删除本地标记，不取消链上交易，不自动发送。
- 状态卡明确标注“原交易付款账户/收款地址”；有原操作时隐藏新表单，避免当前账户与
  原请求混在一起。未修改用户的已有记录。getAddress 的大小写规范化不改变地址本身。
- 手工恢复依赖用户选择本次交易 Hash：字段匹配不唯一证明它属于本次请求，不自动匹配
  同地址同金额的历史交易。没有加入区块扫描、索引服务、联系人、ERC-20 或批量能力。
- 验证：33 项针对性测试、改动文件 ESLint、TypeScript 与 Webpack 构建通过；4 项浏览器
  检查通过，包含请求钱包后立刻刷新、手工 Hash 恢复、原账户/链核对与不自动重发。
  本次未重复全量测试，基线为 d2b21be 的 417 项通过；浏览器使用受控钱包/RPC。

## ETH 可靠性审计修复（2026-11-20）

- `TransferDraftProvider` 仅持有收款地址和金额，继续位于 Portfolio 布局；Review 仍属于表单，
  输入、账户、链或连接器变化后作废。`NativeTransferOperationProvider` 位于应用的 Wagmi／Query
  Provider 内，离开 Portfolio 进入支持页面再返回，也不会重建正在等待钱包的控制器。
- `restoreState` 表达读取记录的 loading／ready／error；`task` 表达 validating／wallet／receipt／
  clearing，`busy` 从 task 派生。状态组件不再另存 recovering 来猜测当前业务阶段。
- Web Locks 使用同源的固定操作键和 ifAvailable；锁持续到本次钱包请求或查询结束，不排队
  自动发送。拿锁后重读记录，已有操作就恢复，不能覆盖。清理也遵守同一把锁，并核对记录 ID；
  其他页面正在等待钱包时无法清理标记。页面销毁会释放浏览器锁，本地标记仍阻止自动重发。
- storage 事件只同步展示，不承担互斥。保存 Hash 失败时保留内存 Hash，其他页面的旧记录
  不能覆盖它。原存储 schema／key 保持兼容，不加入新的持久化框架或依赖。
- 记录读取失败时显示重试与确认清理入口。清理前再次检查：如果已经出现有效记录，则恢复它，
  不删除其他页面刚保存的操作。存储或 Web Locks 不可用时阻止发送；部署要求 HTTPS，localhost
  可用于本地开发。删除本地记录不取消链上交易。
- Receipt 仍手动查询。成功和 Revert 都使原链发送方及接收方的 ETH 余额 Query 失效，不根据
  当前已切换的钱包账户去刷新错误对象；回执查询失败仍保留原操作及 Hash。
- 验证：430 项测试通过、2 项真实服务集成跳过，TypeScript／ESLint／Diff 与 Webpack 构建通过；
  4 项 Chromium E2E 通过，增加实际跨标签页锁、storage 同步及退出共享布局再返回的回归。
  E2E 使用受控钱包／RPC，未验证真实 MetaMask 互操作或真实链上发送。既有 Viem/Ox Tempo
  构建 warning 保留，未为消除它引入额外依赖。

## Send UX 第一批（2026-11-21）

- 改动集中在发送页：一个填写卡片与一个 Review 阶段互斥显示；金额为主视觉，完整收款地址
  在复核中保留，付款账户／网络／费用次级排列。全局布局、基础组件默认尺寸与其他业务不变。
- fieldset 自身使用 grid gap，修正 display: contents 导致外层 space-y 无法分隔字段的问题；
  本流程主要输入和按钮高 48px，320px 窄屏只压缩辅助间距，不隐藏交易信息。
- 展示余额使用与总览相同参数的 useBalance Query，地址与 Sepolia 参与身份；加载不显示为 0，
  错误隐藏缓存值并允许重试。它只提供填写参考，预检／提交继续读取最新余额与费用。
- Review 使用原有 preparation 状态，不新增 Store 或通用 Hook。进入复核聚焦标题，返回修改
  聚焦收款输入；首次进入不自动聚焦，校验失败聚焦首个无效字段。草稿与刷新边界维持原约定。
- 主按钮文案改为“前往钱包确认”。本批不修改交易控制器、签名参数、多页面锁、恢复及回执。
- 验证：433 项测试通过、2 项真实服务集成跳过，TypeScript／ESLint／Diff／Webpack 构建通过；
  4 项 Chromium E2E 通过，检查实际焦点、余额按账户变化、无横向溢出、320px／390px 确认按钮
  在视口内，及此前的钱包拒绝、刷新恢复、跨标签页和离开布局等安全回归。
- 已查看截图：send-form-desktop.png、send-desktop.png、send-mobile.png，以及桌面／手机暗色
  Review，均由受控钱包和 RPC 生成，位于忽略提交的 test-results。没有真实发币或真实手机验证。
- 总览空状态、恢复操作对话框和全局 Button 动画规范保留为后续独立调整，不扩大本批范围。

## 已知 Hash 自动追踪（2026-11-21）

- 仅补回执观察：应用级控制器中的 TanStack Query 等待固定 Sepolia／操作 ID／Hash；没有 Hash
  时不启动等待，不请求签名或猜测交易标识。导航不重建控制器，刷新从原记录重新追踪。
- 使用 Viem 的原始 Receipt 区分 success／reverted。每轮最多等待 120 秒、4 秒轮询；可重试的
  读取错误额外重试一次，超时和内容不匹配直接暂停。暂停保留原记录，用户可继续查询。
  Query 管请求状态，持久化操作管交易事实；网络错误不会写成链上失败。
- 等待不占用 Web Lock。结果核对完成后短暂排队拿锁，重读记录并核对操作 ID、账户、链、
  收款人、金额和原 Hash；新操作、卸载或已过期的观察结果不能覆盖当前记录。
- 加速核对发送方／nonce／原支付内容后保存新 Hash 和原 Hash。取消、改付分别为 cancelled／
  replaced；另一笔交易执行成功不代表原支付成功。扩展字段兼容旧 v1 记录和现有固定锁键。
  已保存替换元数据的记录刷新后直接验证新 Hash；未发现替换证据时保留未知状态，不猜测终态。
- 正常确认和 Revert 都会使原链相关地址的 ETH 余额缓存失效。没有新增依赖、Store、Provider
  或通用交易框架；原来的未返回 Hash 恢复入口及钱包拒绝／不确定提交边界保留。
- 验证：462 项单元／组件测试通过、2 项真实服务集成跳过，TypeScript／ESLint／Diff／Webpack
  production build 通过；4 项 Chromium E2E 通过，Pending 刷新后无需点击查询即可确认。
  单元测试覆盖超时恢复、网络有界重试、替换身份、迟到结果、卸载丢弃与 v1 存储兼容。
  E2E 是受控钱包／RPC；真实 MetaMask 加速／取消和真实链上发送未验证，既有构建 warning 保留。

## USDC 准备与复核（2026-11-21）

- 用户已完成直接 transfer 的设计学习，本批只实现填写 → 预检 → Review。发送页支持 ETH／USDC
  选择；ETH 保持可发送，USDC 复核页明确暂未开放发送，不请求签名／approve／写交易。
- NativeTransferPanel 更名为 TransferPanel，保留原 ETH 表单和既有连接／Sepolia／未决操作门禁。
  新 Erc20TransferForm 只处理已登记的 Sepolia USDC，未增加新的 Provider、Hook 或状态库。
- 原 Draft Provider 按资产隔离两份草稿，切换不会把 ETH 数量解释为 USDC；离开 Send 后保留
  选中资产和输入，刷新清空。Review 随表单卸载，输入／账户／链／连接器／资产变化都需重新预检。
- 展示余额复用总览的 USDC Query；预检重新读取 token/native 余额和 decimals。只接受登记的
  6 位精度；余额或元数据问题不进入模拟。simulateContract 必须明确返回 true，false、无返回值、
  Revert 和 RPC 错误都不能进入 Review；Revert 与读取故障使用不同提示。
- 使用同一份 transfer 参数执行模拟与 estimateContractGas。ETH 预算为 gas × maxFeePerGas，
  原生币 value 为 0，不能加上代币数量。Review 包含付款账户、链、合约、业务收款人、最小单位
  数量、编码 calldata、费用上限与余额快照。现有 ETH 提交／锁／持久化／回执逻辑未改动。
- 后续提交应扩展统一交易操作模型及代币 calldata／Transfer 日志核对；本批不提前造通用框架，
  不复制平行发送控制器，不对任意代币兼容作出承诺。
- 验证：478 项单元／组件测试通过、2 项真实服务集成跳过，TypeScript／ESLint／Diff／Webpack
  构建和 4 项 Chromium E2E 通过。新增失败分支、竞态、草稿隔离、ABI 编解码、导航恢复验证；
  资产选择器位于标题栏，320px／390px 无横向溢出，ETH 确认按钮完整在视口内。已查看最终
  ETH／USDC 手机截图。ESLint 忽略生成的浏览器报告／结果，避免 trace 工具包被当作业务源码。
  使用受控钱包／RPC；未验证真实 USDC 模拟或链上发送，既有 Viem/Ox Tempo 构建 warning 保留。

## USDC 提交与交易证据（2026-11-21）

- 原 ETH 控制器、Provider、记录、回执与状态组件更名为 Transfer，并服务两种资产；保留一套
  发送／查询／清理生命周期和原 Web Lock。TransferPanel 负责表单选择，共用连接及写链门禁。
- Review 提交前重读余额／精度、重做模拟和费用估算，核对登记资产、账户／链／连接器及
  calldata；发生变化要求新 Review。发送共用 sendTransaction，ERC-20 的 to 为合约、value 为 0。
- 记录模型 v2 显式区分 kind，amount 保存资产最小单位数量；ERC-20 额外保存登记资产 ID、
  合约和精度。读取 v1 ETH 时归一化 value → amount，旧数据不直接删除／覆盖。storage key 和
  Web Lock 名继续使用历史键，避免旧标签页绕过同源互斥；旧代码无法识别 v2 时应停止写操作。
- transferReceipt.ts 用相同规则处理自动等待与手动 Hash 恢复，核对原 payload、replacement
  sender/nonce 和回执。USDC success 还要求登记合约的 Transfer from/to/value 匹配；缺少证据
  时保留 Hash 暂停，不能视作 Revert 或允许自动重发。取消／替换不误报原转账成功。
- 回执完成后失效原链相关地址的 ETH 和该代币 balanceOf Query；当前已切换的钱包不改变原
  交易归属。不新增授权、批量、后台索引器或任意代币兼容。
- 验证：508 项单元／组件测试通过、2 项真实服务集成跳过，TypeScript／ESLint／Diff／Webpack
  构建及 4 项 Chromium E2E 通过。浏览器用真实 Viem 编码／解码核对 USDC 钱包参数和事件，
  Pending 刷新后自动恢复，在切换账户／链后仍查询原交易。全部为受控钱包／RPC，真实 MetaMask
  Sepolia USDC 发送、加速／取消尚未验收；既有 Viem/Ox Tempo 构建 warning 保留。
- 学习入口：Erc20TransferForm → useTransferOperation → transferOperationStorage → transferReceipt
  → TransferStatus。下一步只做小额真实钱包手动验收和针对性学习，不自动扩展其他业务。

## 学习协作约定与连接状态索引（历史：2026-11-19，36ca945）

- 每次保持一个模块、小范围改动；先理解业务规则，再迁移普通转账，不恢复高级功能。
- 关键边界使用少量中文注释。教学日志仅在开发环境输出，不记录完整地址、签名、密钥或会话。
- 用户要求本次不调整页面中的测试相关文案。后续做公开文案清理时，删除教学占位/调试提示；
  网络与资产信息仍按真实运行环境表达，不能仅删掉 Sepolia 的标识来冒充主网产品。
- 当前只增加注释与一个开发日志位置，不迁移转账、不删除额外模块、不调整展示文案。
- 阅读顺序：wagmiConfig.ts（共享 store 和恢复线索）→ app/providers.tsx（挂载时恢复）→
  PortfolioWalletEntry.tsx（订阅状态与日志）→ walletConnection.ts（就绪门禁）→
  PortfolioBalances.tsx（账户/链查询隔离）。
- 在开发网站的浏览器 Console 筛选 `[钱包状态]`，观察刷新、账户/链切换与断开。
  此处 useEffect 仅打印结果，不负责恢复；实际恢复由 WagmiProvider/Connector 完成。
  开发 Strict Mode 可能使首次日志重复，重挂载也会重新打印；不表示重复请求连接。
- 已核对当前依赖源码：useConnection → watchConnection/getConnection →
  useSyncExternalStoreWithTracked；Provider 默认 reconnectOnMount=true。
  当前默认 localStorage 保存连接元数据，刷新后仍需 connector.isAuthorized/connect 重新确认。
- 本次验证：TypeScript、改动文件 ESLint、相关 4 个文件的 29 项现有用例通过。
