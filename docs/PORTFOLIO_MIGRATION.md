# Bullet Portfolio migration checkpoint

## Product and collaboration boundary

- Keep this repository. The product scope is an external-wallet EVM DApp: connection/reconnection,
  asset reads, ordinary ETH/ERC-20 transfers, and accurate transaction tracking/recovery.
- Latest approved scope (2026-11-19): minimal overview, global wallet entry and Sepolia ETH/USDC
  balances only in this batch. SIWE/cloud features are deferred, not a prerequisite or next milestone.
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
- P1 used `feat/portfolio-shell`; the current bounded wallet change uses `feat/portfolio-wallet`
  from shell commit `a56ce8f`.
- No release tag existed at the start. “V1/V2” currently names product iterations, not released versions.
- Local annotated tag `checkpoint/wallet-workbench` now points to `d2119f6` for prototype recovery.
  It is not a released v1 tag. No push or merge has been performed.
- Prefer small feature branches and reviewed changes. Tags identify accepted release commits. Add
  release/maintenance branches only when the delivery process needs parallel stabilization/support.
- Existing untracked PRODUCT_SPEC.md and PRODUCTION_ROADMAP.md are outside this change.

## Route and runtime decisions

- `/` now redirects to `/portfolio`; the previous workbench is no longer mounted or linked.
- Current product route: `/portfolio` only. Unimplemented Send/Activity placeholders were removed.
- Root `app/layout.tsx` and `app/providers.tsx` remain the common runtime/provider boundary.
- `app/portfolio/layout.tsx`, page components, and PortfolioShell are Server Components.
  PortfolioNav is now a Server Component with one link. PortfolioWalletEntry and PortfolioBalances
  contain the wallet interaction/queries; ThemeToggle reuses the existing client UI.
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

Discuss and migrate ordinary Send only: draft, Review, preflight and explicit account/chain submission
binding. Then handle receipt classification and refresh recovery. Do not automatically add SIWE,
Activity, batch, AI or other business modules.

Known core gaps remain tracked from the read-only audit: explicit account/chain binding, simulation
completion gating, reverted receipt vs observation errors, and browser-storage failure/expiry.

## 学习协作约定与连接状态索引（2026-11-19）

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
