/**
 * AES-256 encryption for tokens stored in the database.
 * The key comes from ENCRYPTION_KEY env var (32+ chars recommended).
 */
import CryptoJS from 'crypto-js';

function getKey(): string {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length < 16) throw new Error('ENCRYPTION_KEY must be at least 16 characters');
  return key;
}

export function encrypt(plaintext: string): string {
  if (!plaintext) return '';
  return CryptoJS.AES.encrypt(plaintext, getKey()).toString();
}

export function decrypt(ciphertext: string): string {
  if (!ciphertext) return '';
  try {
    const bytes = CryptoJS.AES.decrypt(ciphertext, getKey());
    return bytes.toString(CryptoJS.enc.Utf8);
  } catch {
    return '';
  }
}
