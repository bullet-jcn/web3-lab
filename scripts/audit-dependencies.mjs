import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { evaluateAuditReport } from './npm-audit-policy.mjs'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const auditLevelArgument = process.argv.find((argument) => argument.startsWith('--audit-level='))
const auditLevel = auditLevelArgument?.split('=')[1] ?? 'high'
const omitDev = process.argv.includes('--omit=dev')
const auditArguments = ['audit', '--json', ...(omitDev ? ['--omit=dev'] : [])]
const result = spawnSync('npm', auditArguments, {
  cwd: projectRoot,
  encoding: 'utf8',
  maxBuffer: 10 * 1024 * 1024,
})

if (result.error) throw result.error

let report
try {
  report = JSON.parse(result.stdout)
} catch {
  console.error(result.stderr || 'npm audit returned invalid JSON')
  process.exit(1)
}

if (report.error || report.message) {
  console.error(report.error?.summary || report.message || 'npm audit failed')
  process.exit(1)
}

const policy = JSON.parse(
  readFileSync(resolve(projectRoot, 'ops/security/npm-audit-exceptions.json'), 'utf8'),
)
const evaluation = evaluateAuditReport(report, policy, { auditLevel })

for (const { advisory, exception } of evaluation.accepted) {
  console.warn(
    `Accepted ${advisory.severity} advisory ${exception.advisory} for ${advisory.name}; ` +
      `owner=${exception.owner}; expires=${exception.expiresOn}`,
  )
}

if (evaluation.unexpected.length > 0) {
  for (const finding of evaluation.unexpected) {
    const advisory = finding.advisory
    console.error(
      advisory
        ? `Unexpected ${advisory.severity} advisory ${advisory.url} for ${advisory.name}`
        : `Unexpected ${finding.severity} vulnerability for ${finding.package}: ${finding.reason}`,
    )
  }
  process.exit(1)
}

console.log(
  `npm audit policy passed at level ${auditLevel}; ` +
    `${evaluation.accepted.length} time-bounded advisory exception(s) accepted.`,
)
