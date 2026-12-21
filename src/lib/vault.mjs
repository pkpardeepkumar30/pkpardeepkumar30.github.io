// Password-locked "vault" for the private admin pages.
// Shared by scripts/admin.mjs (Node, on your computer) and the /admin/ page (browser),
// so both sides use exactly the same format and settings.
//
// The pages are gzipped and encrypted with AES-256-GCM. The key comes from the username
// and password through PBKDF2-SHA256 with 600,000 iterations and a random salt.
// Only the encrypted vault is published; without the password it is unreadable.

export const VAULT_FORMAT = 'pk-admin-vault';
export const KDF_ITERATIONS = 600_000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** @param {Uint8Array} bytes */
export function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** @param {string} text */
export function fromBase64(text) {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

/** @param {Uint8Array} bytes @param {'gzip'} format @param {boolean} compress */
async function transform(bytes, format, compress) {
  const stream = new Blob([bytes]).stream().pipeThrough(
    compress ? new CompressionStream(format) : new DecompressionStream(format)
  );
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Turn username + password into the 256-bit key bytes.
 * @param {string} username @param {string} password @param {Uint8Array} salt @param {number} iterations
 */
export async function deriveKeyBytes(username, password, salt, iterations) {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`${username.trim().toLowerCase()}\n${password}`),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, 256);
  return new Uint8Array(bits);
}

/** @param {Uint8Array} keyBytes */
const aesKey = (keyBytes) => crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);

/**
 * Encrypt a payload (any JSON value) into a vault object.
 * @param {string} username @param {string} password @param {unknown} payload
 */
export async function sealVault(username, password, payload) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyBytes = await deriveKeyBytes(username, password, salt, KDF_ITERATIONS);
  const packed = await transform(encoder.encode(JSON.stringify(payload)), 'gzip', true);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(keyBytes), packed);
  return {
    format: VAULT_FORMAT,
    version: 1,
    kdf: { name: 'PBKDF2-SHA256', iterations: KDF_ITERATIONS, salt: toBase64(salt) },
    cipher: { name: 'AES-256-GCM', iv: toBase64(iv) },
    data: toBase64(new Uint8Array(sealed))
  };
}

/**
 * Key bytes for a vault, from username + password.
 * @param {any} vault @param {string} username @param {string} password
 */
export function vaultKey(vault, username, password) {
  return deriveKeyBytes(username, password, fromBase64(vault.kdf.salt), vault.kdf.iterations);
}

/**
 * Decrypt a vault. Throws if the key is wrong or the vault was altered.
 * @param {any} vault @param {Uint8Array} keyBytes
 */
export async function openVault(vault, keyBytes) {
  if (vault?.format !== VAULT_FORMAT || vault.version !== 1) throw new Error('Unknown vault format');
  const packed = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(vault.cipher.iv) },
    await aesKey(keyBytes),
    fromBase64(vault.data)
  );
  return JSON.parse(decoder.decode(await transform(new Uint8Array(packed), 'gzip', false)));
}
