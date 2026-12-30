import test from 'node:test'
import assert from 'node:assert'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Examples live outside dist, so resolve them from the package root (dist/test -> ../..).
const examplesDirectory = join(__dirname, '..', '..', 'examples')
const coreNodeTypes = new Set(['tab', 'inject', 'debug', 'comment'])

for (const file of readdirSync(examplesDirectory).filter(name => name.endsWith('.json'))) {
  test(`example ${file} is importable: known node types, wires point at existing nodes`, () => {
    const nodes: any[] = JSON.parse(readFileSync(join(examplesDirectory, file), 'utf8'))
    const ids = new Set(nodes.map(node => node.id))
    for (const node of nodes) {
      assert.ok(coreNodeTypes.has(node.type) || node.type.startsWith('bacnet-'), `${node.id}: unexpected type ${node.type}`)
      for (const target of (node.wires ?? []).flat()) assert.ok(ids.has(target), `${node.id} wires to missing ${target}`)
      if (node.network) assert.ok(ids.has(node.network), `${node.id}: network ${node.network} missing`)
      if (typeof node.points === 'string') assert.ok(Array.isArray(JSON.parse(node.points)), `${node.id}: points is not a JSON array`)
    }
  })
}
