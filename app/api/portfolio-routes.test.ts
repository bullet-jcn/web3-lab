import { afterEach, expect, it, vi } from 'vitest'
import { DELETE as removeAccount } from './account/route'
import { POST as logout } from './auth/logout/route'
import { GET as nonce } from './auth/nonce/route'
import { GET as session } from './auth/session/route'
import { POST as verify } from './auth/verify/route'
import * as watchlist from './watchlist/route'

afterEach(() => vi.unstubAllEnvs())

it.each(['production', 'preview'])('disables legacy handlers on Vercel %s before reading cookies', async (environment) => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('VERCEL_ENV', environment)
  vi.stubEnv('BACKEND_STORAGE_MODE', undefined)

  for (const handler of [removeAccount, logout, nonce, session, verify, watchlist.GET, watchlist.POST, watchlist.DELETE]) {
    const response = await handler(new Request('https://portfolio.example.com'))
    expect(response.status).toBe(404)
    expect(response.headers.has('set-cookie')).toBe(false)
    expect(response.headers.get('cache-control')).toBe('no-store')
  }
})
