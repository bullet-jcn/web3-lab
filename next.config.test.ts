import { describe, expect, it } from 'vitest'
import nextConfig, { createSecurityHeaders, securityHeaders } from './next.config'
import { getRpcConnectSources } from './lib/rpc'

it('leaves deployment IDs to the build platform so the same commit can be redeployed', () => {
  expect(nextConfig).not.toHaveProperty('deploymentId')
})

describe('security headers', () => {
  it('applies the security baseline to every route', async () => {
    const configured = await nextConfig.headers?.()

    expect(configured).toEqual([{ source: '/:path*', headers: securityHeaders }])
    expect(Object.fromEntries(securityHeaders.map(({ key, value }) => [key, value]))).toMatchObject({
      'Content-Security-Policy': expect.stringContaining("frame-ancestors 'none'"),
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    })
    const csp = Object.fromEntries(securityHeaders.map(({ key, value }) => [key, value]))[
      'Content-Security-Policy'
    ]
    for (const source of getRpcConnectSources()) {
      expect(csp).toContain(source)
    }
    expect(csp).not.toContain('/v2/')
    expect(csp).not.toContain('undefined')
  })

  it('produces a minimal self-hosted runtime artifact', () => {
    expect(nextConfig.output).toBe('standalone')
  })

  it('allows React debugging eval only in development', () => {
    const developmentCsp = Object.fromEntries(
      createSecurityHeaders('development').map(({ key, value }) => [key, value]),
    )['Content-Security-Policy']
    const productionCsp = Object.fromEntries(
      createSecurityHeaders('production').map(({ key, value }) => [key, value]),
    )['Content-Security-Policy']

    expect(developmentCsp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'")
    expect(productionCsp).toContain("script-src 'self' 'unsafe-inline'")
    expect(productionCsp).not.toContain("'unsafe-eval'")
  })
})
