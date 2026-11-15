import { access, cp } from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()
const standaloneRoot = path.join(root, '.next', 'standalone')

await access(path.join(standaloneRoot, 'server.js'))
await Promise.all([
  cp(path.join(root, 'public'), path.join(standaloneRoot, 'public'), {
    recursive: true,
    force: true,
  }),
  cp(path.join(root, '.next', 'static'), path.join(standaloneRoot, '.next', 'static'), {
    recursive: true,
    force: true,
  }),
])
