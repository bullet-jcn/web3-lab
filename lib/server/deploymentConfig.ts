export type DeploymentEnvironment = 'local' | 'preview' | 'staging' | 'production'
export type DeploymentStorageMode = 'legacy-cookie' | 'postgres' | 'disabled'
export type ObservabilityDelivery = 'platform' | 'otlp'

export interface DeploymentConfig {
  environment: DeploymentEnvironment
  releaseId: string
  appOrigin: string
  nextDeploymentId?: string
  storageMode: DeploymentStorageMode
}

export interface ReleasePreflightResult extends DeploymentConfig {
  observabilityDelivery: ObservabilityDelivery
  independentRpcFallbacks: number
}

interface ReleasePreflightOptions {
  allowLegacyCookieRollback?: boolean
}

const RELEASE_ID = /^[0-9a-f]{7,64}$/
const DEPLOYED_ENVIRONMENTS = new Set<DeploymentEnvironment>([
  'preview',
  'staging',
  'production',
])
const FALLBACK_RPC_ENV_NAMES = [
  'NEXT_PUBLIC_ETHEREUM_SEPOLIA_RPC_FALLBACK_URL',
  'NEXT_PUBLIC_ETHEREUM_MAINNET_RPC_FALLBACK_URL',
  'NEXT_PUBLIC_BASE_SEPOLIA_RPC_FALLBACK_URL',
  'NEXT_PUBLIC_BASE_MAINNET_RPC_FALLBACK_URL',
] as const

function readEnvironment(value: string | undefined, nodeEnv: string | undefined): DeploymentEnvironment {
  if (value === 'local' || value === 'preview' || value === 'staging' || value === 'production') {
    return value
  }
  if (value !== undefined) {
    throw new Error('DEPLOYMENT_ENVIRONMENT must be local, preview, staging, or production')
  }
  if (nodeEnv === 'production') {
    throw new Error('DEPLOYMENT_ENVIRONMENT is required in production')
  }
  return 'local'
}

function readStorageMode(value: string | undefined, nodeEnv: string | undefined): DeploymentStorageMode {
  if (value === 'legacy-cookie' || value === 'postgres') return value
  if (value !== undefined) throw new Error('BACKEND_STORAGE_MODE must be legacy-cookie or postgres')
  if (nodeEnv === 'production') throw new Error('BACKEND_STORAGE_MODE is required in production')
  return 'legacy-cookie'
}

function readOrigin(
  value: string | undefined,
  environment: DeploymentEnvironment,
): string {
  if (!value && environment === 'local') return 'http://localhost:3000'
  if (!value) throw new Error('APP_ORIGIN is required for deployed environments')

  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('APP_ORIGIN must be a valid origin')
  }

  if (
    url.username
    || url.password
    || (url.pathname !== '/' && url.pathname !== '')
    || url.search
    || url.hash
  ) {
    throw new Error('APP_ORIGIN must not contain credentials, a path, query, or fragment')
  }
  if (environment !== 'local' && url.protocol !== 'https:') {
    throw new Error('APP_ORIGIN must use HTTPS outside local development')
  }
  if (environment === 'local' && url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('APP_ORIGIN must use HTTP or HTTPS')
  }
  return url.origin
}

function readReleaseId(value: string | undefined, environment: DeploymentEnvironment): string {
  if (!value && environment === 'local') return 'local'
  if (!value || !RELEASE_ID.test(value)) {
    throw new Error('RELEASE_ID must be an immutable 7-64 character lowercase Git commit SHA')
  }
  return value
}

function assertStrongAuthSecret(value: string | undefined): void {
  if (!value || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('AUTH_COOKIE_SECRET must be a base64-encoded random secret')
  }
  const bytes = Buffer.from(value, 'base64')
  if (bytes.byteLength < 32) {
    throw new Error('AUTH_COOKIE_SECRET must contain at least 32 random bytes')
  }
}

function requirePublicIdentifier(name: string, value: string | undefined): void {
  const normalized = value?.trim()
  if (!normalized || normalized.startsWith('your-') || normalized.length > 256) {
    throw new Error(`${name} must be configured for release`)
  }
}

function requirePublicContact(env: Record<string, string | undefined>): void {
  const operatorName = env.NEXT_PUBLIC_OPERATOR_NAME?.trim()
  if (!operatorName || operatorName.length > 100 || /[\u0000-\u001f\u007f]/u.test(operatorName)) {
    throw new Error('NEXT_PUBLIC_OPERATOR_NAME must be configured for release')
  }
  const supportEmail = env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim()
  if (!supportEmail || supportEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
    throw new Error('NEXT_PUBLIC_SUPPORT_EMAIL must be configured for release')
  }
}

function requireHttpsUrl(name: string, value: string | undefined): void {
  if (!value) throw new Error(`${name} must be configured for release`)
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error(`${name} must be a valid HTTPS URL`)
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error(`${name} must be a credential-free HTTPS URL`)
  }
}

function readObservabilityDelivery(env: Record<string, string | undefined>): ObservabilityDelivery {
  const value = env.OBSERVABILITY_DELIVERY
  if (value !== 'platform' && value !== 'otlp') {
    throw new Error('OBSERVABILITY_DELIVERY must be platform or otlp')
  }
  if (value === 'otlp') {
    requireHttpsUrl(
      'OTEL_EXPORTER_OTLP_ENDPOINT',
      env.OTEL_EXPORTER_OTLP_ENDPOINT ?? env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT,
    )
  }
  return value
}

// V1 在 Vercel 默认只提供钱包产品。显式选择后端模式时仍执行完整的服务端校验。
export function isVercelPortfolio(env: Record<string, string | undefined> = process.env) {
  return env.NODE_ENV === 'production'
    && (env.VERCEL_ENV === 'production' || env.VERCEL_ENV === 'preview')
    && env.BACKEND_STORAGE_MODE === undefined
}

export function readDeploymentConfig(
  env: Record<string, string | undefined> = process.env,
): DeploymentConfig {
  if (isVercelPortfolio(env)) {
    if (env.DATABASE_URL || env.REDIS_URL) {
      throw new Error('Configured persistence requires an explicit BACKEND_STORAGE_MODE')
    }
    const environment = readEnvironment(env.VERCEL_ENV, env.NODE_ENV)
    const releaseId = readReleaseId(env.VERCEL_GIT_COMMIT_SHA, environment)
    if ((env.DEPLOYMENT_ENVIRONMENT && env.DEPLOYMENT_ENVIRONMENT !== environment)
      || (env.RELEASE_ID && env.RELEASE_ID !== releaseId)) {
      throw new Error('Deployment identity conflicts with Vercel Git deployment')
    }
    const previewOrigin = environment === 'preview' && env.VERCEL_URL
      ? `https://${env.VERCEL_URL}`
      : undefined
    requirePublicIdentifier('NEXT_PUBLIC_ALCHEMY_API_KEY', env.NEXT_PUBLIC_ALCHEMY_API_KEY)
    return {
      environment,
      releaseId,
      appOrigin: readOrigin(env.APP_ORIGIN ?? previewOrigin, environment),
      nextDeploymentId: env.NEXT_DEPLOYMENT_ID || undefined,
      storageMode: 'disabled',
    }
  }

  const environment = readEnvironment(env.DEPLOYMENT_ENVIRONMENT, env.NODE_ENV)
  if (DEPLOYED_ENVIRONMENTS.has(environment) && env.NODE_ENV !== 'production') {
    throw new Error('Deployed environments require NODE_ENV=production')
  }

  const releaseId = readReleaseId(env.RELEASE_ID, environment)
  const nextDeploymentId = env.NEXT_DEPLOYMENT_ID?.trim() || undefined
  if (environment !== 'local' && nextDeploymentId !== releaseId) {
    throw new Error('NEXT_DEPLOYMENT_ID must exactly match RELEASE_ID')
  }

  if (environment !== 'local') assertStrongAuthSecret(env.AUTH_COOKIE_SECRET)

  return {
    environment,
    releaseId,
    appOrigin: readOrigin(env.APP_ORIGIN, environment),
    nextDeploymentId,
    storageMode: readStorageMode(env.BACKEND_STORAGE_MODE, env.NODE_ENV),
  }
}

export function assertReleasePreflight(
  env: Record<string, string | undefined> = process.env,
  options: ReleasePreflightOptions = {},
): ReleasePreflightResult {
  const config = readDeploymentConfig(env)
  if (config.environment === 'local') {
    throw new Error('Release preflight cannot target the local environment')
  }
  if (config.storageMode === 'legacy-cookie' && !options.allowLegacyCookieRollback) {
    throw new Error('Release requires BACKEND_STORAGE_MODE=postgres')
  }

  requirePublicIdentifier('NEXT_PUBLIC_ALCHEMY_API_KEY', env.NEXT_PUBLIC_ALCHEMY_API_KEY)
  if (config.storageMode !== 'disabled') requirePublicContact(env)

  let independentRpcFallbacks = 0
  for (const name of FALLBACK_RPC_ENV_NAMES) {
    const value = env[name]
    if (value) {
      requireHttpsUrl(name, value)
      independentRpcFallbacks += 1
    }
  }
  if (
    config.storageMode !== 'disabled'
    && (config.environment === 'staging' || config.environment === 'production')
    && independentRpcFallbacks !== FALLBACK_RPC_ENV_NAMES.length
  ) {
    throw new Error('Staging and production require an independent RPC fallback for every supported chain')
  }

  return {
    ...config,
    observabilityDelivery: config.storageMode === 'disabled' && !env.OBSERVABILITY_DELIVERY
      ? 'platform'
      : readObservabilityDelivery(env),
    independentRpcFallbacks,
  }
}
