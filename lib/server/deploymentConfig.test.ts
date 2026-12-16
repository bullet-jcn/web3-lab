import { Buffer } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import { assertReleasePreflight, readDeploymentConfig } from './deploymentConfig'

const strongSecret = Buffer.alloc(32, 7).toString('base64')
const releaseId = 'a'.repeat(40)

function deployedEnvironment(overrides: Record<string, string | undefined> = {}) {
  return {
    NODE_ENV: 'production',
    DEPLOYMENT_ENVIRONMENT: 'staging',
    RELEASE_ID: releaseId,
    NEXT_DEPLOYMENT_ID: releaseId,
    APP_ORIGIN: 'https://staging.example.com',
    AUTH_COOKIE_SECRET: strongSecret,
    BACKEND_STORAGE_MODE: 'postgres',
    NEXT_PUBLIC_ALCHEMY_API_KEY: 'alchemy-public-identifier',
    NEXT_PUBLIC_OPERATOR_NAME: 'Sentinel Labs',
    NEXT_PUBLIC_SUPPORT_EMAIL: 'support@example.com',
    NEXT_PUBLIC_ETHEREUM_SEPOLIA_RPC_FALLBACK_URL: 'https://rpc-1.example.com/key',
    NEXT_PUBLIC_ETHEREUM_MAINNET_RPC_FALLBACK_URL: 'https://rpc-2.example.com/key',
    NEXT_PUBLIC_BASE_SEPOLIA_RPC_FALLBACK_URL: 'https://rpc-3.example.com/key',
    NEXT_PUBLIC_BASE_MAINNET_RPC_FALLBACK_URL: 'https://rpc-4.example.com/key',
    OBSERVABILITY_DELIVERY: 'platform',
    ...overrides,
  }
}

describe('deployment configuration', () => {
  it('uses explicit safe defaults only for local development', () => {
    expect(readDeploymentConfig({ NODE_ENV: 'development' })).toEqual({
      environment: 'local',
      releaseId: 'local',
      appOrigin: 'http://localhost:3000',
      nextDeploymentId: undefined,
      storageMode: 'legacy-cookie',
    })
  })

  it('binds a deployed environment to one origin and immutable release', () => {
    expect(readDeploymentConfig(deployedEnvironment())).toMatchObject({
      environment: 'staging',
      releaseId,
      appOrigin: 'https://staging.example.com',
      nextDeploymentId: releaseId,
      storageMode: 'postgres',
    })
  })

  it.each([
    [{ NODE_ENV: 'production' }, 'DEPLOYMENT_ENVIRONMENT is required'],
    [deployedEnvironment({ NODE_ENV: 'development' }), 'require NODE_ENV=production'],
    [deployedEnvironment({ APP_ORIGIN: 'http://staging.example.com' }), 'must use HTTPS'],
    [deployedEnvironment({ NEXT_DEPLOYMENT_ID: 'b'.repeat(40) }), 'must exactly match'],
    [deployedEnvironment({ AUTH_COOKIE_SECRET: Buffer.alloc(16).toString('base64') }), 'at least 32'],
  ])('rejects an unsafe deployed configuration', (env, message) => {
    expect(() => readDeploymentConfig(env)).toThrow(message)
  })
})

describe('Vercel portfolio without account services', () => {
  const production = {
    NODE_ENV: 'production',
    VERCEL_ENV: 'production',
    VERCEL_GIT_COMMIT_SHA: releaseId,
    APP_ORIGIN: 'https://portfolio.example.com',
    NEXT_PUBLIC_ALCHEMY_API_KEY: 'public-identifier',
  }

  it('keeps the full Git SHA for release evidence without inventing a deployment ID', () => {
    expect(assertReleasePreflight(production)).toMatchObject({
      environment: 'production', releaseId, nextDeploymentId: undefined,
      storageMode: 'disabled', observabilityDelivery: 'platform',
    })
  })

  it('uses the deployment hostname for Preview and respects the platform deployment ID', () => {
    expect(readDeploymentConfig({
      ...production, VERCEL_ENV: 'preview', APP_ORIGIN: undefined,
      VERCEL_URL: 'preview.example.com', NEXT_DEPLOYMENT_ID: 'dpl_example',
    })).toMatchObject({
      environment: 'preview', appOrigin: 'https://preview.example.com',
      nextDeploymentId: 'dpl_example', releaseId,
    })
  })

  it.each([
    { APP_ORIGIN: '', VERCEL_URL: 'preview.example.com' },
    { APP_ORIGIN: undefined, VERCEL_URL: 'preview.example.com' },
    { VERCEL_GIT_COMMIT_SHA: 'not-a-commit' },
    { NEXT_PUBLIC_ALCHEMY_API_KEY: '' },
    { DATABASE_URL: 'postgres://example.com' },
    { REDIS_URL: 'redis://example.com' },
    { DEPLOYMENT_ENVIRONMENT: 'local' },
    { RELEASE_ID: 'b'.repeat(40) },
  ])('rejects missing or contradictory settings', (override) => {
    expect(() => readDeploymentConfig({ ...production, ...override })).toThrow()
  })

  it('keeps full backend requirements when storage is explicitly enabled', () => {
    expect(() => readDeploymentConfig({ ...production, BACKEND_STORAGE_MODE: 'postgres' }))
      .toThrow('DEPLOYMENT_ENVIRONMENT is required')
  })
})

describe('release preflight', () => {
  it('requires all supported-chain fallbacks in staging and production', () => {
    expect(() => assertReleasePreflight(deployedEnvironment({
      NEXT_PUBLIC_BASE_MAINNET_RPC_FALLBACK_URL: undefined,
    }))).toThrow('independent RPC fallback for every supported chain')
  })

  it('returns only non-secret release evidence', () => {
    const result = assertReleasePreflight(deployedEnvironment())

    expect(result).toEqual({
      environment: 'staging',
      releaseId,
      appOrigin: 'https://staging.example.com',
      nextDeploymentId: releaseId,
      storageMode: 'postgres',
      observabilityDelivery: 'platform',
      independentRpcFallbacks: 4,
    })
    expect(JSON.stringify(result)).not.toContain(strongSecret)
    expect(JSON.stringify(result)).not.toContain('alchemy-public-identifier')
  })

  it('allows legacy storage only for an explicit emergency rollback preflight', () => {
    const env = deployedEnvironment({ BACKEND_STORAGE_MODE: 'legacy-cookie' })
    expect(() => assertReleasePreflight(env)).toThrow('requires BACKEND_STORAGE_MODE=postgres')
    expect(assertReleasePreflight(env, { allowLegacyCookieRollback: true }).storageMode)
      .toBe('legacy-cookie')
  })

  it('requires a real observability delivery mode', () => {
    expect(() => assertReleasePreflight(deployedEnvironment({
      OBSERVABILITY_DELIVERY: undefined,
    }))).toThrow('OBSERVABILITY_DELIVERY must be platform or otlp')
  })

  it('requires a real operator and support contact', () => {
    expect(() => assertReleasePreflight(deployedEnvironment({
      NEXT_PUBLIC_SUPPORT_EMAIL: undefined,
    }))).toThrow('NEXT_PUBLIC_SUPPORT_EMAIL must be configured')
  })
})
