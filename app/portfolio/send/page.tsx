import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, ArrowUpRight, ShieldCheck } from 'lucide-react'

export const metadata: Metadata = { title: '发送资产' }

export default function PortfolioSendPage() {
  return (
    <section aria-labelledby="send-title" className="mx-auto max-w-3xl">
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Send assets</p>
      <h1 id="send-title" className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">发送资产</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">每一笔发送，都从核对账户、网络和收款人开始。</p>

      <ol aria-label="转账流程" className="mt-8 grid grid-cols-3 gap-2 rounded-2xl border bg-card p-4 text-center text-xs text-muted-foreground sm:gap-4 sm:p-5">
        <li><span className="mb-2 block font-mono text-[10px]">01</span>填写交易</li>
        <li><span className="mb-2 block font-mono text-[10px]">02</span>复核与确认</li>
        <li><span className="mb-2 block font-mono text-[10px]">03</span>追踪结果</li>
      </ol>

      <div className="mt-6 rounded-3xl border bg-card px-6 py-12 text-center sm:px-10 sm:py-16">
        <span className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-muted"><ArrowUpRight aria-hidden="true" className="size-7" /></span>
        <h2 className="mt-6 text-xl font-semibold tracking-tight">新版发送入口尚未开放</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">当前可前往钱包工作台使用 Sepolia ETH 与 USDC 转账。发送前请复核钱包中的账户、网络、金额和收款地址。</p>
        <Link href="/" className="mt-7 inline-flex items-center gap-2 rounded-xl bg-foreground px-5 py-3 text-sm font-medium text-background hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          前往钱包工作台 <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      <p className="mt-5 flex items-start gap-2 text-xs leading-5 text-muted-foreground"><ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> 钱包返回交易 Hash 后仍需等待链上结果。查询异常时，请先核实原交易状态，避免重复发送。</p>
    </section>
  )
}
