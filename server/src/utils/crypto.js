import crypto from 'node:crypto';
import { getEnvConfig } from '../config/env.js';

function deriveKey(secret) {
  if (!secret || secret.length < 16) {
    throw new Error('ENCRYPTION_KEY (or COOKIE_SECRET) is not configured in server/.env.');
  }
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptJson(data) {
  const { encryptionKey } = getEnvConfig();
  const key = deriveKey(encryptionKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(data);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptJson(payload) {
  if (!payload) return null;
  const { encryptionKey } = getEnvConfig();
  const key = deriveKey(encryptionKey);
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted payload.');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8'));
}

export function signHmacHex(value, secret) {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

export function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
