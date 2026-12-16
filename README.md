# Bullet Portfolio · web3-lab

An external-wallet EVM portfolio for checking balances, reviewing recent transfers and sending test assets.
The v1 candidate runs on test networks. All signing happens in the connected wallet.

连接浏览器钱包后可查资产、查历史、收发币。当前版本仅面向测试网，测试币不计入真实美元估值。

| 网络 | 查余额与近期转账 | 发送与收款 |
| --- | --- | --- |
| Ethereum Sepolia · 11155111 | ETH、登记的 USDC | ETH、登记的 USDC |
| Base Sepolia · 84532 | ETH | 只读 |

## 本地运行

使用 Node.js 24 和 npm。在仓库根目录的 `.env.local` 中设置 `NEXT_PUBLIC_ALCHEMY_API_KEY` 以启用转账历史。该标识会出现在浏览器中，应限制来源和用量。未配置时余额可使用公开 RPC，交易记录页提供区块浏览器入口。

```bash
npm ci
npm run dev
```

访问 [localhost:3000](http://localhost:3000)，选择浏览器钱包。三条产品路径都不要求 SIWE，不要输入私钥或助记词。

- **总览** `/portfolio` 同一账户可以跨网络查看，按网络筛选，展开核对资产、合约和区块浏览器。收款二维码只包含地址，需要付款方核对网络。
- **发送资产** `/portfolio/send` 仅在 Ethereum Sepolia 开放。预检、复核、钱包确认和回执查询分开处理。切换账户或网络后须重新复核。
- **交易记录** `/portfolio/activity` 支持从外部钱包转入的记录。按网络分别查询最近 50 条转入和 50 条转出候选，从中筛选最多 20 条匹配记录。索引可能延迟，列表不包含内部调用和全部失败尝试。展开后按原链和哈希查询执行状态。

## 关键设计

- **账户隔离**　[资产列表](components/portfolio/PortfolioBalances.tsx) 按地址和链查询。失败的资产单独重试，零余额仅在读取成功后展示。
- **交易恢复**　[发送流程](lib/hooks/useTransferOperation.ts) 保留原始意图，拿到哈希后在原链自动查询。刷新时若只有提交标记，必须先核对钱包活动。页面不会自动重发。USDC 发送结果还会核对 [Transfer 事件](lib/transferReceipt.ts)。
- **历史与回执**　[历史数据](lib/portfolioActivity.ts) 使用 [Alchemy Transfers API](https://www.alchemy.com/docs/data/transfers-api/transfers-endpoints/alchemy-get-asset-transfers)，按链和合约核对代币身份，从原始整数转换金额。索引只用于展示，无法替代发送流程的意图核对。

## 验证与交付

```bash
npm run typecheck
npm run lint
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright 使用受控浏览器钱包与 RPC。需要验证完整历史分支时，构建前配置 Alchemy 公开标识，CI 使用被拦截的占位值。受限环境可用 `npm run build -- --webpack`。首次构建需要访问 Google Fonts。

真实 PostgreSQL 和 Redis 集成另需隔离数据库、迁移和 `RUN_BACKEND_INTEGRATION=true`。保留的旧版账户、SIWE 和关注列表接口有独立服务端要求。正式部署还需通过环境和发布检查。

- [开发与验收](docs/BULLET_PORTFOLIO_DEVELOPMENT.md)
- [迁移与历史原型](docs/PORTFOLIO_MIGRATION.md)
- [后端服务](docs/BACKEND_FOUNDATION.md)
- [部署与回滚](docs/DEPLOYMENT_AND_ROLLBACK.md)
