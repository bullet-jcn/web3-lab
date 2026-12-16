import type { NextConfig } from "next";
import { getRpcConnectSources } from './lib/rpc'

const rpcConnectSources = getRpcConnectSources().join(' ')

export function createSecurityHeaders(nodeEnv = process.env.NODE_ENV) {
  const developmentEvalSource = nodeEnv === 'development' ? " 'unsafe-eval'" : ''

  return [
    { key: 'Content-Security-Policy', value: `default-src 'self'; script-src 'self' 'unsafe-inline'${developmentEvalSource}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ${rpcConnectSources}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  ] as const
}

export const securityHeaders = createSecurityHeaders()

const nextConfig: NextConfig = {
  output: 'standalone',
  // 16.4.6 的独立 React 调试通道可能在关闭后继续写入；改走常规 RSC 调试数据，保留热更新。
  experimental: { reactDebugChannel: false },
  deploymentId: process.env.NEXT_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA,
  async headers() {
    return [{ source: '/:path*', headers: [...securityHeaders] }]
  },
};

export default nextConfig;
