const severityRank = {
  info: 0,
  low: 1,
  moderate: 2,
  high: 3,
  critical: 4,
}

function isAtLeast(severity, auditLevel) {
  return severityRank[severity] >= severityRank[auditLevel]
}

function resolveAdvisories(vulnerabilities, packageName, visited = new Set()) {
  if (visited.has(packageName)) return []
  visited.add(packageName)

  const vulnerability = vulnerabilities[packageName]
  if (!vulnerability || !Array.isArray(vulnerability.via)) return []

  return vulnerability.via.flatMap((via) => {
    if (typeof via === 'string') {
      return resolveAdvisories(vulnerabilities, via, new Set(visited))
    }
    return [via]
  })
}

function exceptionMatches(exception, advisory, now) {
  const expiresAt = Date.parse(`${exception.expiresOn}T23:59:59.999Z`)
  return (
    Number.isFinite(expiresAt) &&
    now.getTime() <= expiresAt &&
    exception.source === advisory.source &&
    exception.advisory === advisory.url?.split('/').at(-1) &&
    exception.package === advisory.name &&
    exception.severity === advisory.severity
  )
}

export function evaluateAuditReport(report, policy, { auditLevel, now = new Date() }) {
  if (!(auditLevel in severityRank)) {
    throw new Error(`Unsupported audit level: ${auditLevel}`)
  }
  if (!report || typeof report !== 'object' || !report.vulnerabilities) {
    throw new Error('npm audit did not return a vulnerability report')
  }
  if (!policy || policy.version !== 1 || !Array.isArray(policy.exceptions)) {
    throw new Error('Unsupported npm audit exception policy')
  }

  const accepted = new Map()
  const unexpected = new Map()

  for (const [packageName, vulnerability] of Object.entries(report.vulnerabilities)) {
    if (!isAtLeast(vulnerability.severity, auditLevel)) continue

    const advisories = resolveAdvisories(report.vulnerabilities, packageName).filter((advisory) =>
      isAtLeast(advisory.severity, auditLevel),
    )
    if (advisories.length === 0) {
      unexpected.set(`unresolved:${packageName}`, {
        package: packageName,
        severity: vulnerability.severity,
        reason: 'No root advisory could be resolved',
      })
      continue
    }

    for (const advisory of advisories) {
      const key = `${advisory.source}:${advisory.name}`
      const exception = policy.exceptions.find((candidate) =>
        exceptionMatches(candidate, advisory, now),
      )
      if (exception) {
        accepted.set(key, { advisory, exception })
      } else {
        unexpected.set(key, { advisory, affectedPackage: packageName })
      }
    }
  }

  return {
    accepted: [...accepted.values()],
    unexpected: [...unexpected.values()],
  }
}
