import { PolicyPage } from '@/components/legal/PolicyPage'

export default function RiskDisclosurePage() {
  return (
    <PolicyPage eyebrow="Risk" title="链上操作风险披露">
      <section>
        <h2>非托管不等于无风险</h2>
        <p>密钥留在钱包中可以减少托管风险，但恶意签名、错误网络、错误地址、合约漏洞、无限授权、钓鱼界面和被攻陷的钱包仍可能造成不可逆损失。</p>
      </section>
      <section>
        <h2>模拟的边界</h2>
        <p>模拟只说明在指定区块状态与假设下调用是否能够执行。签名和真实打包之间，余额、授权、价格、Nonce、Gas、合约实现及链状态都可能改变，所以模拟成功不保证交易成功或经济结果符合预期。</p>
      </section>
      <section>
        <h2>交易状态</h2>
        <ul>
          <li>钱包返回 Hash 只表示已获得广播标识，不表示成功。</li>
          <li>Receipt success 表示 EVM 没有 revert，不自动证明业务目的正确。</li>
          <li>交易可能被加速、取消、替换、重组或长时间保持未知。</li>
          <li>刷新时如果没有取得交易哈希，请先核对钱包活动，避免重复付款。</li>
        </ul>
      </section>
      <section>
        <h2>核对钱包请求</h2>
        <p>这里的普通 ETH 和 USDC 发送无需代币授权。如钱包请求授予第三方额度，请停止操作并核对网站和合约地址。</p>
      </section>
      <section>
        <h2>覆盖声明</h2>
        <p>收发仅支持 Ethereum Sepolia 的 ETH 和已登记 USDC。测试资产不代表真实资金。转账预检无法识别所有恶意合约或错误的收款对象。</p>
      </section>
    </PolicyPage>
  )
}
