# Bullet Portfolio 开发文档

> 2026-12-15 · v1.0 进入候选版本审核。钱包、资产、近期交易历史已接入，正式发布待验收。

## 1. 产品定义与用户

Bullet Portfolio 是使用外部钱包的 EVM 资产查看、普通转账与交易追踪 DApp。
目标用户已经拥有 MetaMask 等钱包，希望清楚知道自己在哪条链、使用哪个账户、发送什么，
并在刷新或查询故障后继续确认交易结果。

核心任务：**查资产、查历史、收发币**。

第一版交付范围：

- 浏览器钱包连接、恢复、断开、账户与网络变化。
- 总览支持 Ethereum Sepolia 的 ETH、USDC 和 Base Sepolia 的 ETH。按网络筛选，展开查看资产详情。
- ETH 和登记 USDC 的发送、地址复制与二维码收款，写操作继续限定 Sepolia。
- 金额精度、余额、Gas、合约模拟与 Review；实际请求绑定复核过的意图。
- 用户拒绝、广播、Pending、Receipt、Revert、替换及刷新恢复。
- Activity 展示支持账户、网络和资产范围内近期的链上转入与转出，包括由其他钱包发起的转账。

**当前产品导航只有总览、发送资产、交易记录。收款保留为总览中的轻量弹窗。**
发送页支持填写、预检、Review、钱包提交、自动回执追踪与刷新恢复。钱包主流程已有代码和受控自动化验证，真实钱包证据仍待补齐。资产与历史按目标网络只读查询，不要求用户切换钱包网络。

Swap、K 线与实时行情留给同一项目的后续版本。独立授权管理、Permit2、AI 风险解释、联系人、跨链、批量、DeFi 仓位和 SIWE/云端收藏移出 v1.0 验收。收发币沿用外部钱包签名；现有后端与旧功能的保留记录见 [迁移检查点](PORTFOLIO_MIGRATION.md)。

## 2. 代码与证据基线

| 项目 | 当前事实 | 本次处理 |
| --- | --- | --- |
| 原型代码 | `d2119f6`，原分支 `feature/multi-chain-data-layer` | 保留为迁移基线 |
| 新工作分支 | P1 `feat/portfolio-shell`，P2 `feat/portfolio-wallet`；本批 `feat/eth-transfer-preparation` | 复用共同根布局与 Provider |
| 版本标记 | `checkpoint/wallet-workbench` 指向 `d2119f6`；package.json 为 0.1.0 | 原型恢复点，不是正式发布 Tag |
| 默认入口 | `/` 重定向 `/portfolio` | 移除旧工作台挂载与跳转 |
| 当前产品路由 | `/portfolio`、`/portfolio/send`、`/portfolio/activity` | ETH 与登记 USDC 共用发送和追踪流程，历史独立读取 |
| 最近本地验证 | 2026-12-16 干净安装后 360 项 Vitest、5 项 Chromium E2E、类型检查、ESLint 和 Webpack 构建通过 | 本地跳过两项数据库与 Redis 集成测试，浏览器使用受控钱包与 RPC |
| 发布检查 | 已有 CI 与发布门禁 | 交付时以候选版本的运行结果为准 |
| 真实钱包证据 | 记录尚缺完整的 Sepolia 发送、回执与刷新恢复链路 | 钱包短验收补齐 |

初次验证被 Next CLI 安全提示中止。核对 npm 和官方公告后，已将 Next 与 eslint-config-next
精确升级到 16.4.6，并完成上述回归。详见 [依赖安全记录](DEPENDENCY_SECURITY.md)。

## 3. 信息架构与数据承诺

| 页面/入口 | 用户任务 | 数据范围 |
| --- | --- | --- |
| Overview（已实现） | 查看资产、按网络筛选、打开资产详情 | Ethereum Sepolia ETH/USDC、Base Sepolia ETH，查询失败可单独重试 |
| 全局钱包入口（当前） | 连接、恢复、切换网络、断开 | 所选账户、实际钱包网络；不请求后端登录 |
| Send（已实现，待真实验收） | 预检、复核、提交、追踪与恢复 | 原账户和原链的 Sepolia ETH/USDC 操作 |
| Receive（已实现） | 复制地址或扫码收款 | 展示当前账户地址及 Sepolia 网络提示 |
| Activity（已实现） | 查看近期转入、转出及交易详情 | 按账户和链读取支持范围内的链上记录；当前发送状态可关联本地未决记录 |

Assets 沿用 Overview 的资产列表。资产详情重点展示所属网络、余额与资产标识。
只读查询按目标链和账户取数。发送继续检查钱包网络，在 Send 验收已有的精度、Gas、模拟和 Review。

未读取/读取失败显示“—”或明确错误；成功读取零余额才显示 0。测试币不展示为真实美元资产。
当前仅展示余额数量，不做美元估值。

## 4. 路由与运行边界

```text
app/layout.tsx                         Server：根 HTML、字体、全局样式
└─ app/providers.tsx                   Client：主题、Wagmi、Query 与应用级 TransferOperationProvider
   ├─ app/page.tsx                     Server：重定向 /portfolio
   └─ app/portfolio/layout.tsx         Server：新版共享产品布局
      ├─ TransferDraftProvider        Client：跨页面草稿
      ├─ PortfolioShell               Server：导航区域、顶部、正文、页脚
      │  ├─ PortfolioNav              Client：总览/发送资产/交易记录，按路径高亮
      │  ├─ PortfolioWalletEntry      Client：Wagmi 状态与钱包弹窗
      │  └─ ThemeToggle               Client：主题交互
      ├─ page.tsx                     Server：Overview 页面组合
      │  └─ PortfolioBalances         Client：当前账户的链上查询
      ├─ activity/page.tsx            Server：近期转账
      │  └─ PortfolioActivity         Client：按网络与账户查询索引、展开查回执
      └─ send/page.tsx                Server：ETH/USDC 发送页
         ├─ TransferStatus            Client：原操作信息、自动回执与手工恢复入口
         └─ TransferPanel             Client：草稿、预检与 Review
```

页面/布局默认 Server Component。`'use client'` 定义客户端模块图的入口；被客户端模块导入的
普通组件不会因为自己没写指令就自动成为服务端专用。通过 children 传入的服务端渲染结果
可与 Client Provider 组合，不需要把整个应用都变成 Client Component。

Server Component 的实现不作为客户端模块下发，但 HTML、RSC 输出、传入 Client Component
的 props 都会发给浏览器。秘密数据不能输出到这些位置。Client Component 首次也可被服务端
预渲染，再由浏览器 hydration，不能把 `'use client'` 理解为“只在浏览器执行”。

P1 曾发现并修复一个 metadata 层级问题：portfolio/layout 的 title.template 仅作用于
子 route segment，不作用于同层的 portfolio/page。因此 Overview 使用显式完整标题。
P1 曾验证三个占位页面。P2 删除占位子路径，后续逐步接通 Send。Activity 随链上历史实现接入导航。

`app/api/**/route.ts` 是已有后端接口。`api` 是本项目的路径约定；Route Handler 可以放在
app 的其他路径下，通过导出的 GET/POST 等处理 HTTP 请求。`page.tsx` 单数表示页面入口。

旧版登录和收藏界面已移除。以下接口仍可通过 HTTP 访问，V1 页面不调用它们。

| 接口 | 用途 | 约束 |
| --- | --- | --- |
| GET /api/auth/nonce | SIWE 挑战 | 时效、一次性、滥用限制 |
| POST /api/auth/verify | 验签、创建 Session | Origin、domain、URI、nonce、时间、链、签名校验 |
| GET /api/auth/session | 当前后端身份 | 不缓存私有响应；故障不伪装成未登录 |
| POST /api/auth/logout | 注销 Session | 与断开钱包是独立动作 |
| GET、POST、DELETE /api/watchlist | 读取和维护收藏 | 依赖后端会话 |
| DELETE /api/account | 删除账户数据 | 需要登录和明确确认 |

普通余额查询和转账不要求 SIWE。当前账户入口只管理钱包连接，不放登录面板。
数据库、Redis、Cookie secret 及后端限流属于 Server 责任；钱包签名仍由外部钱包执行。
SIWE 正式验收建议复用现有 PostgreSQL/Redis 模式以支持单次 nonce 消费和会话撤销，并完成真实服务验证；
开发默认 legacy-cookie 模式不视为已经具备相同的防重放保证。后端不可用不应阻断公开链上查询。

## 5. 状态所有权

| 状态 | 所有者 | 不能混淆的边界 |
| --- | --- | --- |
| 账户、链、Connector、连接/恢复状态 | Wagmi | 连接记录不证明此刻可写；不另造重复的钱包全局状态 |
| 余额、metadata、费用、模拟结果 | TanStack Query + Wagmi/Viem | 查询身份包含链、账户以及相关资产/调用参数 |
| 近期交易 | TanStack Query | 按链、地址和方向独立查询；索引记录不作为自动关联 Hash 的证据 |
| 输入草稿 | Portfolio 共享布局的 TransferDraftProvider | 可保留收款人和金额；不代表用户已确认 |
| Review | 不可变意图快照 | 显式账户、链、资产、整数金额；上下文变化后失效 |
| 已提交交易 | 按原账户/链固定的交易记录 | 不跟随顶部当前钱包重新归属 |
| 后端 Session | HttpOnly Cookie + 服务端验证；Query 展示状态 | 与钱包断开/切换分开；不自动继承别人的身份 |

当前不引入 Zustand、第二套 QueryClient 或第二套 WagmiProvider。
只在迁移具体模块时抽离其业务 Hook/纯函数，不先建通用交易框架。

当前查询以 `status === 'connected'` 且地址、chainId、connector 齐备为就绪条件。
`reconnecting` 即使带有旧地址也不展示旧余额、不启用查询。ETH 查询显式传地址和 Sepolia
chainId；USDC 的 chainId、合约、balanceOf 参数共同组成查询身份。只读查看不切链，发送和收款需先切到 Ethereum Sepolia。
RPC 出错时不把已有缓存当作最新余额展示；单资产显示“—”并可重试，真实零余额才显示 0。

ETH 准备在用户点击预览后调用已配置的 Sepolia Public Client。先读取当前付款账户余额，
再估算该收款地址/整数金额的 Gas 和 EIP-1559 费用，复用整数预算函数。
这是单次操作的准备结果，不另外建立 Query 缓存或全局交易状态。
草稿保存在 Portfolio 共享布局的 TransferDraftProvider；往返总览/发送页不丢输入。
Review 仍属于发送表单，离开 Send 或账户/链/connector 改变时丢弃。
输入修改和卸载使 requestId 失效；每次异步返回也直接 getConnection(config) 检查最新上下文。
Review 是此次估算快照，不保证未来执行成功。实际提交前重新检查账户、余额、Gas 和费用；
条件超出 Review 预算时要求重新预览。请求显式绑定 account/chainId/connector/to/value 及费用上限。

## 6. 转账执行契约（当前实现范围见下方说明）

### Review 最少包含

`account`、`chainId`、资产类型、ERC-20 合约与 decimals（如适用）、收款地址、整数金额、
展示金额、Gas 预算及对应的检查上下文。Connector 身份/本轮准备标识用于拒绝过期的异步结果。

### 准备与提交

1. 钱包必须处于 connected，恢复完成，目标链正确。
2. 本地校验地址与金额，使用 parseEther/parseUnits 转 bigint；禁止 JS 浮点数参与真实资金计算。
3. 查询对应账户/链/资产的余额。ETH 覆盖金额加 Gas；Token 余额和原生币 Gas 分别检查。
4. 估算执行 Gas、读取费用参数。ERC-20 模拟需成功完成且对应同一意图；error 为空不代表完成。
5. 展示付款账户、网络、资产、合约、收款人、金额和预计 Gas；完成中的检查不能放行。
6. 提交前再次核对准备上下文。请求显式指定付款账户、链及复核内容，避免使用变化后的默认值。
7. Hash 返回后建立内存追踪，再尝试持久化；持久化失败必须可见，不得抹掉内存记录。
8. 按交易原链获取 Receipt，区分 receipt success/reverted 与查询异常；随后更新相关余额。

这些检查不必机械串行，可按数据依赖并行；模拟与估算也有重叠，但不能把一种结果当作所有校验。
模拟是特定状态下的预执行，不保证未来实际执行成功；钱包可能重新估算费用，预检无法替代最终确认。

### 变化与故障

| 场景 | 必须行为 |
| --- | --- |
| 预览前/后切账户或链 | 保留草稿；Review、账户相关结论与过期模拟失效；重新校验 |
| 恢复连接中仍有旧地址 | 显示恢复中，禁用签名/写操作入口 |
| 请求钱包后切账户，旧请求迟到返回 Hash | 按请求时的原账户/链保存，不能丢弃或写到新账户名下 |
| 请求钱包后刷新，尚未可靠存下 Hash | 保留操作标记，显示提交结果待核对；不得推断未发送或自动重发 |
| 用户拒签、尚无 Hash | 明确本次未完成提交；允许回到草稿重新复核 |
| RPC 查询失败且已有 Hash | 结果未知，保留记录；只提供重新查询，不自动重发 |
| Receipt reverted | 明确执行失败，终止这笔 Pending；不得伪装为查询超时或持续锁死 |
| 加速/取消/其他替换 | 跟踪替换 Hash，并准确解释对应结果，不把不同内容当成功 |
| 刷新/关闭后再打开 | 验证存储记录并恢复观察；不自动请求签名或重发 |
| 存储不可用/容量不足 | 保持内存观察，说明刷新恢复受限 |
| 未决记录超过旧 TTL | 不因时间到了就当作未发送或直接清除阻止重复发送的证据 |

后续存储阶段：`awaiting-wallet` 表示已发出钱包请求但未可靠取得 Hash；取得 Hash 后，
将同一条记录更新为 `submitted` 并保存 Hash。刷新后不再显示等待钱包，而是按原链查询。
Receipt 明确后记录 `confirmed` / `reverted`；查询异常只更新观察错误，不把已提交阶段改成失败。
上述阶段由 `transferOperationStorage` 与 `useTransferOperation` 支持，ETH 与登记 USDC 共用。
初始标记写入失败时阻止钱包请求；已取得 Hash 后写入失败则保留内存记录并显示恢复受限。
刷新后有 Hash 的记录一律恢复为 submitted，再从原链查询；不直接信任本地成功状态。
已有 Hash 的交易按原链自动查回执，查询失败时可重试。查询核对原始交易意图，USDC 成功还要求匹配的 `Transfer` 事件。
缺 Hash 时可从本次钱包活动手工关联，核对意图后继续查回执。未出回执时保留已经恢复的 Hash。
用户另可在核对/取消钱包待处理请求后，显式确认清除本地未决标记；这不取消任何链上交易。
原交易状态存在时不再展示被锁住的新转账表单；原交易地址不随当前钱包账户变化。
草稿与 Review 刷新后重建，不自动预检。

“成功”表示按明确确认策略观察到成功 Receipt，不宣称已经最终不可逆。
首次验收明确记录确认数与重组限制；不把无限等待、未知结果或掉池推测当成确定失败。

## 7. Git 与渐进迁移

- 保留仓库和共同根布局，在 `/portfolio` 逐模块迁移；旧代码通过 checkpoint Tag 对照恢复。
- 长期目标采用可集成的 main、小范围功能分支、PR、CI、review、合并；一个版本可包含多个 PR。
- 分支名字按职责描述，如 feat/portfolio-shell、fix/transfer-context；日期不是强制规则。
- Tag 标识通过验收的发布提交；release 分支只在并行稳定/维护版本确有需要时使用。
- 本次以 feat/eth-transfer-preparation 向 main 提交 PR，保留原型历史。审核、合并和发布是独立步骤。
- 钱包收款已提交在 `1384e93`。UX 修正、清理、资产和历史已分批提交。旧原型恢复点为 `d2119f6`。
- 小提交对应完整可验证的改动。回退使用 revert 等保留历史的方法；线上回滚指向已验证构建产物。
- 默认入口和钱包主线已切换到新版。移除 AI 解释接口，保留身份与关注列表后端和已保存记录，详见迁移检查点。

## 8. 一次一个模块的开发与学习

沿用现有顺序。布局、最小总览与普通转账的 P0–P4 迁移证据保存在 [迁移检查点](PORTFOLIO_MIGRATION.md)。

| 原有阶段 | 当前进度 | v1.0 验收重点 |
| --- | --- | --- |
| Wallet 短验收 | 待真人验收。已实现连接、切换、收款和 ETH/USDC 发送与回执恢复 | 用真实钱包在 Sepolia 核对连接、切链、拒签、ETH/USDC 小额发送、回执和 Pending 刷新恢复，并记录结果 |
| Portfolio Overview / Assets | 两条测试网的余额、筛选及详情已接入 | 自动化覆盖账户隔离、零余额与局部读取失败 |
| Activity | 已实现独立链上历史及按需查询回执 | 自动化覆盖外部钱包转入、网络切换、单侧失败。真实钱包到帐仍需核对 |
| Security | 关键预检与防护已在 Send | 合入 Wallet 与交付验收，覆盖切账户/链、余额与 Gas 检查、拒签、链上失败、RPC 出错和刷新恢复 |
| 产品与工程验收 | 现有本地回归、构建和 CI 配置有记录 | 按候选版本复核浏览器、CI 和在线演示，保留可讲解的工程案例 |

每批先讨论业务规则与取舍，Codex 完成机械实现；用户负责解释、提出变更、参与排障和验收。
验证采用与风险匹配的纯函数/组件/浏览器/真实钱包证据，不为简单样式重复写无意义测试。
通过后更新记录，形成一个可讲述案例并提交，再进入下一批；不依赖旧聊天记忆。

## 9. 当前已知缺口与最终收口

发送页的持久化记录服务当前交易的恢复，用户收尾后可以清掉这条记录。Activity 使用 Alchemy Transfers API，独立获取转入和转出，前台每分钟刷新。每方向查询最近 50 条非零候选，按链和代币合约过滤，按网络及事件 ID 去重，按区块排序后展示最近 20 条。仅覆盖普通 ETH 转账和登记的 USDC 事件，未覆盖内部调用或全部失败尝试。索引可能滞后；列表已收录与回执执行结果分开显示，不能据此自动补上缺失的 Hash。缺少公开 Alchemy 标识时显示服务未配置及区块浏览器入口。

v1.0 交付沿用原验收要求。用户能连接钱包、查资产与历史、完成测试网收发并核对结果。关键异常有可复现的验证，候选版本有 CI、可运行的演示和三个可讲清的工程案例。自动化覆盖、真实钱包验收和线上演示分别记录。

## 10. 配套设计

见 [界面与交互规范](BULLET_PORTFOLIO_DESIGN.md)。旧原型与截图保留供参考。页面与数据范围以本文件第 3 节和第 8 节为准。
设计稿里的余额、地址、费用、Hash、结果
全部是标记过的静态/交互示意；不调用钱包、RPC 或真实后端，不是验收证据。

截图保存在 docs/design，分别展示总览、Send Review、Activity 和手机布局。
