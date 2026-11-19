# Bullet Portfolio 开发文档

> 文档版本：0.4.1 · 2026-11-19 · 第三步补齐无 Hash 刷新后的手工恢复入口；真实钱包验收及自动追踪仍待完成。
> 本文描述收敛后的目标，不等于现有实现已经满足要求。

## 1. 产品定义与用户

Bullet Portfolio 是使用外部钱包的 EVM 资产查看、普通转账与交易追踪 DApp。
目标用户已经拥有 MetaMask 等钱包，希望清楚知道自己在哪条链、使用哪个账户、发送什么，
并在刷新或查询故障后继续确认交易结果。

核心任务：**查看支持资产 → 准备转账 → 复核 → 钱包确认 → 追踪结果**。

第一版交付范围：

- 浏览器钱包连接、恢复、断开、账户与网络变化。
- 明确支持范围内的 ETH/ERC-20 余额；写操作继续限定 Sepolia ETH 和登记的 USDC。
- 金额精度、余额、Gas、合约模拟与 Review；实际请求绑定复核过的意图。
- 用户拒绝、广播、Pending、Receipt、Revert、替换及刷新恢复。
- 本应用、本设备记录的交易视图；不宣称是地址的全部链上历史。

**当前交付总览、全局钱包入口、Sepolia ETH/USDC 余额与 ETH 转账准备页。**
`/portfolio/send` 包含填写、预检、Review、显式请求钱包、原账户/原链提交记录与手动回执查询。
已有 Hash 刷新后恢复记录，仍需查询链上结果，不自动重发。Activity、SIWE 不挂载。

本轮冻结：SIWE/云端收藏、Permit2、授权扫描、AI 解释、Swap、跨链、市场发现、DeFi 仓位。
原子/顺序批量及旧转账工作台源码已删除；ENS、地址簿、剪贴板和最大金额辅助实现也已删除。
ERC-20 的地址/金额解析、资产注册与旧通用交易存储仍保留，不接入新 Send 页面。
保留已有后端代码；仅在将来确有私有云端数据需求时再评估 SIWE，不把它排成强制下一步。
不生成、接收或保存私钥/助记词，不开发独立钱包或托管账户。

## 2. 代码与证据基线

| 项目 | 当前事实 | 本次处理 |
| --- | --- | --- |
| 原型代码 | `d2119f6`，原分支 `feature/multi-chain-data-layer` | 保留为迁移基线 |
| 新工作分支 | P1 `feat/portfolio-shell`，P2 `feat/portfolio-wallet`；本批 `feat/eth-transfer-preparation` | 复用共同根布局与 Provider |
| 版本标记 | `checkpoint/wallet-workbench` 指向 `d2119f6`；package.json 为 0.1.0 | 原型恢复点，不是正式发布 Tag |
| 默认入口 | `/` 重定向 `/portfolio` | 移除旧工作台挂载与跳转 |
| 当前产品路由 | `/portfolio`、`/portfolio/send` | Send 已接入 ETH 准备流程；无 Activity 占位页 |
| 自动检查 | 基线全量 417 项通过；本次修复的 33 项针对用例、ESLint、TypeScript、生产构建通过 | 两项真实服务测试未运行；没有执行真实资金操作 |
| 新页面浏览器检查 | 16.4.6 standalone：4 项 E2E 通过，包含钱包/余额、ETH 预检与 Review、账户/链变化、刷新、RPC 重试、390px/320px | 使用可控 EIP-1193/EIP-6963 Provider 与 RPC；不是实际钱包兼容性或资金流程证据 |
| 安全门禁 | Next 安全补丁已升级；生产依赖审计仍被 picomatch 高危公告阻断 | 未添加新豁免，不能据此发布 |
| 真实资金流程 | 旧文档记录测试覆盖，但缺与当前候选关联的完整真实钱包证据 | 后续按模块补证据 |

初次验证被 Next CLI 安全提示中止。核对 npm 和官方公告后，已将 Next 与 eslint-config-next
精确升级到 16.4.6，并完成上述回归。详见 [依赖安全记录](DEPENDENCY_SECURITY.md)。

## 3. 信息架构与数据承诺

| 页面/入口 | 用户任务 | 数据范围 |
| --- | --- | --- |
| Overview（当前） | 查看 ETH/USDC 数量 | 当前账户的 Sepolia 余额 |
| 全局钱包入口（当前） | 连接、恢复、切换网络、断开 | 所选账户、实际钱包网络；不请求后端登录 |
| Send（当前准备阶段） | 输入、预检、复核 | 明确绑定账户/链的 ETH 意图；后续才请求钱包 |
| 交易追踪（后续） | 恢复并查询本应用交易 | 原账户/原链；独立 Activity 页面暂缓 |

Assets 作为 Overview 的一份资产列表，不再叠加余额卡、近期操作、资产抽屉或重复入口。
Security 的预检内容后续进入 Send。
收款仅指展示/复制当前地址并明确网络，不引入充值托管或支付订单业务。

未读取/读取失败显示“—”或明确错误；成功读取零余额才显示 0。测试币不展示为真实美元资产。
没有价格源时不显示总美元估值、收益率或价格图。设计示例不进入真实页面数据。

## 4. 路由与运行边界

```text
app/layout.tsx                         Server：根 HTML、字体、全局样式
└─ app/providers.tsx                   Client：现有主题、Wagmi、Query Provider
   ├─ app/page.tsx                     Server：重定向 /portfolio
   └─ app/portfolio/layout.tsx         Server：新版共享产品布局
      ├─ TransferDraftProvider        Client：跨页面草稿与唯一 ETH 操作控制器
      ├─ PortfolioShell               Server：导航区域、顶部、正文、页脚
      │  ├─ PortfolioNav              Client：总览/发送 ETH，按路径高亮
      │  ├─ PortfolioWalletEntry      Client：Wagmi 状态与钱包弹窗
      │  └─ ThemeToggle               Client：主题交互
      ├─ page.tsx                     Server：Overview 页面组合
      │  └─ PortfolioBalances         Client：当前账户的链上查询
      └─ send/page.tsx                Server：ETH 准备页
         ├─ NativeTransferStatus      Client：原操作信息与手动回执核对
         └─ NativeTransferPanel       Client：草稿、预检与 Review
```

页面/布局默认 Server Component。`'use client'` 定义客户端模块图的入口；被客户端模块导入的
普通组件不会因为自己没写指令就自动成为服务端专用。通过 children 传入的服务端渲染结果
可与 Client Provider 组合，不需要把整个应用都变成 Client Component。

Server Component 的实现不作为客户端模块下发，但 HTML、RSC 输出、传入 Client Component
的 props 都会发给浏览器。秘密数据不能输出到这些位置。Client Component 首次也可被服务端
预渲染，再由浏览器 hydration，不能把 `'use client'` 理解为“只在浏览器执行”。

P1 曾发现并修复一个 metadata 层级问题：portfolio/layout 的 title.template 仅作用于
子 route segment，不作用于同层的 portfolio/page。因此 Overview 使用显式完整标题。
P1 曾验证三个占位页面；P2 删除占位子路径。本批只重新加入已接入准备逻辑的 Send。

`app/api/**/route.ts` 是已有后端接口。`api` 是本项目的路径约定；Route Handler 可以放在
app 的其他路径下，通过导出的 GET/POST 等处理 HTTP 请求。`page.tsx` 单数表示页面入口。

已有 HTTP 接口保留，但当前新版不调用：

| 接口 | 用途 | 约束 |
| --- | --- | --- |
| GET /api/auth/nonce | SIWE 挑战 | 时效、一次性、滥用限制 |
| POST /api/auth/verify | 验签、创建 Session | Origin、domain、URI、nonce、时间、链、签名校验 |
| GET /api/auth/session | 当前后端身份 | 不缓存私有响应；故障不伪装成未登录 |
| POST /api/auth/logout | 注销 Session | 与断开钱包是独立动作 |

普通余额查询和转账不要求 SIWE。当前账户入口只管理钱包连接，不放登录面板。
数据库、Redis、Cookie secret、模型密钥及后端限流属于 Server 责任；钱包签名仍由外部钱包执行。
SIWE 正式验收建议复用现有 PostgreSQL/Redis 模式以支持单次 nonce 消费和会话撤销，并完成真实服务验证；
开发默认 legacy-cookie 模式不视为已经具备相同的防重放保证。后端不可用不应阻断公开链上查询。

## 5. 状态所有权

| 状态 | 所有者 | 不能混淆的边界 |
| --- | --- | --- |
| 账户、链、Connector、连接/恢复状态 | Wagmi | 连接记录不证明此刻可写；不另造重复的钱包全局状态 |
| 余额、metadata、费用、模拟结果 | TanStack Query + Wagmi/Viem | 查询身份包含链、账户以及相关资产/调用参数 |
| 输入草稿 | Send 内的 UI 状态 | 可保留收款人和金额；不代表用户已确认 |
| Review | 不可变意图快照 | 显式账户、链、资产、整数金额；上下文变化后失效 |
| 已提交交易 | 按原账户/链固定的交易记录 | 不跟随顶部当前钱包重新归属 |
| 后端 Session | HttpOnly Cookie + 服务端验证；Query 展示状态 | 与钱包断开/切换分开；不自动继承别人的身份 |

当前不引入 Zustand、第二套 QueryClient 或第二套 WagmiProvider。
只在迁移具体模块时抽离其业务 Hook/纯函数，不先建通用交易框架。

当前查询以 `status === 'connected'` 且地址、chainId、connector 齐备为就绪条件。
`reconnecting` 即使带有旧地址也不展示旧余额、不启用查询。ETH 查询显式传地址和 Sepolia
chainId；USDC 的 chainId、合约、balanceOf 参数共同组成查询身份。错链先请求切换。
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
上述阶段现已在 nativeTransferOperationStorage 与 useNativeTransferOperation 实现。
初始标记写入失败时阻止钱包请求；已取得 Hash 后写入失败则保留内存记录并显示恢复受限。
刷新后有 Hash 的记录一律恢复为 submitted，再从原链查询；不直接信任本地成功状态。
查询会核对链上 from/to/value 与记录，区分 success/reverted、未出回执及 RPC 错误。
目前使用手动查询，不自动轮询。没有 Hash 的未知结果可从本次钱包活动复制 Hash，
核对原账户、收款地址、金额和返回 Hash 后保存并继续查回执；未出回执也保留已恢复的 Hash。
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
- 当前完整基线尚在旧功能分支，不从不完整的 main 开始重做。先明确基线集成，再做后续常规 PR。
- 本批相对 `0f4586b` 审查；旧原型恢复点为 `d2119f6`。不擅自推送、合并 main、打正式版本 Tag 或发布。
- 小提交对应完整可验证的改动。回退使用 revert 等保留历史的方法；线上回滚指向已验证构建产物。
- 本次按用户确认先切换默认入口并移除旧页面挂载；保留后端路由、旧模块源码和已保存记录。
  这不构成后端安全隔离；当前资金操作仅限新 ETH 流程，不恢复旧高级模块。

## 8. 一次一个模块的开发与学习

| 批次 | 具体产出 | 验收重点 | 用户参与的关键判断 |
| --- | --- | --- | --- |
| P0 产品/设计评审 | 本文、设计规范、原型 | 已确认；后续缩减以 0.2 范围为准 | 服务谁、哪些功能冻结 |
| P1 公共布局 | 共享布局与响应式 | 已完成；移除后续未接入占位页 | Grid/Flex、Server/Client 边界 |
| P2 最小总览与钱包（已完成） | 钱包入口 + 一份 ETH/USDC 列表 | 恢复、拒绝、切换、断开、0/未知/错误；不调用 SIWE | 连接权限与身份登录的区别；数据何时可信 |
| P3a ETH 准备（已完成） | 单表单、RPC 估算、整数预算、Review | 账户/链隔离、迟到响应、余额不足、RPC 失败、刷新丢弃准备 | 预检不是纯前端判断；Review 绑定什么 |
| P3b ETH 提交（本批） | 显式 account/chainId 请求、持久化阶段、手动回执查询 | 拒签、重复点击、Hash 迟到、刷新恢复、存储失败、查询错误 | 原请求归属与持久化边界 |
| P4 追踪与恢复 | Receipt、替换、持久化 | revert/未知分开，存储失败、刷新不重发 | 哪些是终态，哪些仍需观察 |

每批先讨论业务规则与取舍，Codex 完成机械实现；用户负责解释、提出变更、参与排障和验收。
验证采用与风险匹配的纯函数/组件/浏览器/真实钱包证据，不为简单样式重复写无意义测试。
通过后更新记录，形成一个可讲述案例并提交，再进入下一批；不依赖旧聊天记忆。

P0/P1 已形成检查点。P2 已完成上述本地自动检查；浏览器使用可控 Provider/RPC。
仍需由用户手动确认实际 MetaMask 的连接、余额、切换和断开体验。
本批接上 ETH 提交和基本回执核对，同时修复草稿跨页面丢失与开发 HMR 调试流错误。
后续只完善自动追踪、替换与未知结果恢复及真实钱包证据；不自动扩展 ERC-20、SIWE、批量或 AI。

## 9. 当前已知缺口与最终收口

旧 TokenTransferPanel 已删除，其提交绑定、模拟门禁、Receipt 分类问题不再留在活动页面。
新流程已具备钱包提交、手动查询与手工 Hash 恢复；自动轮询、替换检测尚未实现。
手工 Hash 由用户从本次钱包活动提供，同账户/地址/金额的历史交易不能自动证明属于本次操作。
目前只有一条当前设备的 ETH 操作记录；多标签页并行提交没有跨标签互斥，不宣称支持并发发送。
保留的旧通用存储不用于新 ETH 流程；新操作记录不按 24 小时 TTL 丢弃。
浏览器验证使用受控钱包/RPC；实际 MetaMask 拒签、发送与刷新恢复仍需真实测试网验收。

联系人待办：在 ETH 主线稳定后增加轻量的名称/地址/适用网络保存与选取；选取只填入草稿，
重新校验地址，不复用旧 Review，不为本地联系人强制引入 SIWE 或云端数据库。

达标需有可复现证据：明确支持的钱包与网络，ETH 和 USDC 的真实测试网交易及 Receipt，
Pending 刷新恢复、账户/链变化、拒签与 RPC 故障、确定失败的受控测试；记录限制与验证环境。
不因页面完成、测试数量或原型可点击就宣称资金流程已完成。

## 10. 配套设计

见 [界面与交互规范](BULLET_PORTFOLIO_DESIGN.md)。0.1 原型保留作后续参考，当前以 0.2 缩减说明为准。
设计稿里的余额、地址、费用、Hash、结果
全部是标记过的静态/交互示意；不调用钱包、RPC 或真实后端，不是验收证据。

截图保存在 docs/design，分别展示总览、Send Review、Activity 和手机布局。
