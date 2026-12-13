import crypto from 'node:crypto'

// Minimal RFC 6238 (TOTP) / RFC 4226 (HOTP) implementation built on node:crypto
// so the app does not need an extra authenticator-app dependency.
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const TOTP_PERIOD_SECONDS = 30
const TOTP_DIGITS = 6

export function base32Encode(buffer) {
  let bits = 0
  let value = 0
  let output = ''

  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  }

  return output
}

export function base32Decode(input) {
  const clean = String(input).toUpperCase().replace(/=+$/, '').replace(/\s+/g, '')
  let bits = 0
  let value = 0
  const bytes = []

  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char)
    if (index === -1) {
      throw new Error('Invalid base32 character')
    }
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }

  return Buffer.from(bytes)
}

export function generateTotpSecret(byteLength = 20) {
  return base32Encode(crypto.randomBytes(byteLength))
}

function hotp(secretBuffer, counter) {
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(counter))

  const digest = crypto.createHmac('sha1', secretBuffer).update(message).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff)

  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0')
}

export function generateTotp(secret, { timestamp = Date.now() } = {}) {
  const counter = Math.floor(timestamp / 1000 / TOTP_PERIOD_SECONDS)
  return hotp(base32Decode(secret), counter)
}

// Accepts the current code plus one step either side to tolerate clock drift.
export function verifyTotp(secret, token, { window = 1, timestamp = Date.now() } = {}) {
  const normalized = String(token ?? '').replace(/\s+/g, '')
  if (!/^\d{6}$/.test(normalized) || !secret) {
    return false
  }

  const secretBuffer = base32Decode(secret)
  const counter = Math.floor(timestamp / 1000 / TOTP_PERIOD_SECONDS)

  for (let drift = -window; drift <= window; drift += 1) {
    if (hotp(secretBuffer, counter + drift) === normalized) {
      return true
    }
  }

  return false
}

export function buildOtpAuthUrl({ secret, label, issuer = 'Cafe 147' }) {
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  })
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(label)}?${params.toString()}`
}
