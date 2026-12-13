import assert from 'node:assert/strict'
import test from 'node:test'
import { base32Decode, base32Encode, generateTotp, verifyTotp } from '../src/utils/totp.js'

// RFC 6238 test secret: the ASCII string "12345678901234567890".
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

test('base32 encodes and decodes round-trip', () => {
  const bytes = Buffer.from('12345678901234567890', 'ascii')
  assert.equal(base32Encode(bytes), RFC_SECRET)
  assert.deepEqual(base32Decode(RFC_SECRET), bytes)
})

test('TOTP codes match the RFC 6238 vectors (6-digit truncation)', () => {
  const vectors = [
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ]

  for (const [seconds, expected] of vectors) {
    assert.equal(generateTotp(RFC_SECRET, { timestamp: seconds * 1000 }), expected)
  }
})

test('verifyTotp accepts the current code and tolerates one step of drift', () => {
  const at = 1111111111 * 1000
  assert.equal(verifyTotp(RFC_SECRET, '050471', { timestamp: at }), true)
  // The previous step's code is still accepted inside the drift window.
  assert.equal(verifyTotp(RFC_SECRET, '081804', { timestamp: at }), true)
  assert.equal(verifyTotp(RFC_SECRET, '000000', { timestamp: at }), false)
  assert.equal(verifyTotp(RFC_SECRET, 'not-a-code', { timestamp: at }), false)
})
