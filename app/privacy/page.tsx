import { PolicyPage } from '@/components/legal/PolicyPage'
import { readPublicServiceConfig } from '@/lib/publicServiceConfig'

export default function PrivacyPage() {
  const { operatorName, supportEmail } = readPublicServiceConfig()
  return (
    <PolicyPage eyebrow="Privacy" title="隐私政策">
      <section>
        <h2>运营方与范围</h2>
        <p>{operatorName} 运营本服务。Bullet Portfolio 使用外部钱包读取资产、发起转账和查询交易结果。使用这些功能无需登录后台。</p>
      </section>
      <section>
        <h2>我们处理的数据</h2>
        <ul>
          <li>查询链上数据所需的公开钱包地址、网络、代币合约和交易标识。</li>
          <li>浏览器在本地保存钱包连接信息和最近一笔转账的账户、收款地址、网络、金额、状态及已获取的交易哈希，用于刷新后恢复。</li>
          <li>如使用旧版登录和关注列表接口，服务端还会处理登录消息与签名，并按配置保存会话和关注列表。</li>
          <li>脱敏的请求 ID、固定 Route、状态码、延迟、依赖类别、环境和 Release ID。</li>
        </ul>
        <p className="mt-2">我们不要求或保存助记词和私钥。</p>
      </section>
      <section>
        <h2>用途与第三方</h2>
        <p>钱包和 RPC 服务商处理查询、模拟或提交交易所需的数据。托管与监控服务用于运行应用和排查故障。</p>
      </section>
      <section>
        <h2>保留与删除</h2>
        <ul>
          <li>过期或撤销 Session：在失效后保留最多 30 天。</li>
          <li>未广播的废弃交易意图：最后更新后最多 30 天。</li>
          <li>交易/Receipt 与确定性风险历史：最多 365 天。</li>
          <li>Watchlist 与账户关联：保留至用户主动删除服务数据。</li>
        </ul>
        <p className="mt-2">如需处理旧版服务端数据，请联系支持。清除浏览器站点数据会移除本地恢复记录，请先核对钱包活动并保存交易哈希。清除记录无法取消交易或删除链上活动。</p>
      </section>
      <section>
        <h2>联系</h2>
        {supportEmail
          ? <p>隐私、访问或删除请求：<a className="underline" href={`mailto:${supportEmail}`}>{supportEmail}</a></p>
          : <p>本地构建尚未配置公开支持邮箱；未配置联系人时发布预检不会允许上线。</p>}
      </section>
    </PolicyPage>
  )
}
