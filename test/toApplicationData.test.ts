import test from 'node:test'
import assert from 'node:assert'
import { toApplicationData } from '../src/core/toApplicationData'

test('infers the BACnet type from the JS value and releases with null', () => {
  assert.deepStrictEqual(toApplicationData(null), [{ type: 0, value: null }])
  assert.strictEqual(toApplicationData(21.5)[0].type, 4)
  assert.strictEqual(toApplicationData(1, 'ENUMERATED')[0].type, 9)
  assert.throws(() => toApplicationData(1, 'NOPE'), /Unknown application tag/)
  assert.throws(() => toApplicationData({}), /Cannot infer/)
})
