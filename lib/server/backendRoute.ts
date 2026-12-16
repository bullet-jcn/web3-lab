import { isVercelPortfolio } from './deploymentConfig'
import { observeRoute, type ObservedRouteOptions } from './observability/route'

// 先拦截未启用的旧接口，避免进入 Cookie、签名或数据库逻辑。
export function backendRoute<Args extends unknown[]>(
  options: ObservedRouteOptions,
  handler: (...args: Args) => Promise<Response>,
) {
  return observeRoute(options, (...args: Args) => isVercelPortfolio()
    ? new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
    : handler(...args))
}
