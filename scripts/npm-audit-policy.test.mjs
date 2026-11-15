import { describe, expect, it } from 'vitest'
import { evaluateAuditReport } from './npm-audit-policy.mjs'

const advisory = {
  source: 1243066,
  name: 'zod',
  dependency: 'zod',
  title: 'oversized collection validation',
  url: 'https://github.com/advisories/GHSA-mrhx-c7xc-m3w5',
  severity: 'high',
  range: '<4.6.6',
}

const report = {
  vulnerabilities: {
    '@walletconnect/ethereum-provider': {
      severity: 'high',
      via: ['@reown/appkit'],
    },
    '@reown/appkit': {
      severity: 'high',
      via: ['zod'],
    },
    zod: {
      severity: 'high',
      via: [advisory],
    },
  },
}

const policy = {
  version: 1,
  exceptions: [
    {
      source: 1243066,
      advisory: 'GHSA-mrhx-c7xc-m3w5',
      package: 'zod',
      severity: 'high',
      expiresOn: '2026-12-04',
      owner: 'test owner',
      reason: 'test reason',
    },
  ],
}

describe('npm audit policy', () => {
  it('accepts an exact unexpired root advisory through its dependency chain', () => {
    const result = evaluateAuditReport(report, policy, {
      auditLevel: 'moderate',
      now: new Date('2026-11-04T00:00:00Z'),
    })

    expect(result.unexpected).toEqual([])
    expect(result.accepted).toHaveLength(1)
  })

  it('rejects an expired exception', () => {
    const result = evaluateAuditReport(report, policy, {
      auditLevel: 'high',
      now: new Date('2026-12-05T00:00:00Z'),
    })

    expect(result.accepted).toEqual([])
    expect(result.unexpected).toHaveLength(1)
  })

  it('rejects an advisory that is not explicitly listed', () => {
    const unexpectedReport = structuredClone(report)
    unexpectedReport.vulnerabilities.zod.via = [
      { ...advisory, source: 9999999, url: 'https://github.com/advisories/GHSA-new-risk' },
    ]

    const result = evaluateAuditReport(unexpectedReport, policy, {
      auditLevel: 'high',
      now: new Date('2026-11-04T00:00:00Z'),
    })

    expect(result.accepted).toEqual([])
    expect(result.unexpected).toHaveLength(1)
  })
})
