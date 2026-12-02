/**
 * StudyML Client-Side WebCrypto BYOK Vault
 * Location: frontend/src/services/vault.ts
 *
 * Implements AES-GCM-256 with 600,000 PBKDF2 iterations (OWASP 2024 compliance).
 * Keys are encrypted locally and stored in browser IndexedDB.
 * The backend never receives, logs, or stores student API keys.
 */

import { openDB, IDBPDatabase } from 'idb';

export interface EncryptedVaultRecord {
  provider: 'gemini' | 'openai' | 'groq';
  ciphertext: string; // base64
  salt: string;       // base64 (16 bytes)
  iv: string;         // base64 (12 bytes)
  createdAt: number;
}

const DB_NAME = 'studyml_vault_db';
const STORE_NAME = 'encrypted_keys';
const PBKDF2_ITERATIONS = 600000;

function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getVaultDb(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'provider' });
      }
    },
  });
}

/**
 * Derives an AES-GCM-256 key from a passphrase and salt using PBKDF2 (600,000 iterations).
 */
async function deriveEncryptionKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const passphraseKey = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    passphraseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts an API key with the user's session passphrase and persists ciphertext to IndexedDB.
 */
export async function saveEncryptedKey(
  provider: 'gemini' | 'openai' | 'groq',
  apiKey: string,
  passphrase: string
): Promise<EncryptedVaultRecord> {
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const derivedKey = await deriveEncryptionKey(passphrase, salt);

  const encoder = new TextEncoder();
  const encryptedBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    derivedKey,
    encoder.encode(apiKey)
  );

  const record: EncryptedVaultRecord = {
    provider,
    ciphertext: bufferToBase64(encryptedBuffer),
    salt: bufferToBase64(salt),
    iv: bufferToBase64(iv),
    createdAt: Date.now(),
  };

  const db = await getVaultDb();
  await db.put(STORE_NAME, record);
  return record;
}

/**
 * Decrypts a stored API key using the user's session passphrase.
 * Returns the plaintext key in volatile RAM or throws a cryptographic error if incorrect.
 */
export async function loadDecryptedKey(
  provider: 'gemini' | 'openai' | 'groq',
  passphrase: string
): Promise<string> {
  const db = await getVaultDb();
  const record: EncryptedVaultRecord | undefined = await db.get(STORE_NAME, provider);

  if (!record) {
    throw new Error(`No encrypted key found for provider: ${provider}`);
  }

  const salt = base64ToBuffer(record.salt);
  const iv = base64ToBuffer(record.iv);
  const ciphertext = base64ToBuffer(record.ciphertext);

  const derivedKey = await deriveEncryptionKey(passphrase, salt);

  try {
    const decryptedBuffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      derivedKey,
      ciphertext as unknown as BufferSource
    );

    const decoder = new TextDecoder();
    return decoder.decode(decryptedBuffer);
  } catch {
    throw new Error('Incorrect password or corrupted key vault.');
  }
}

/**
 * Checks whether an encrypted key exists in IndexedDB for the given provider.
 */
export async function hasStoredKey(provider: 'gemini' | 'openai' | 'groq'): Promise<boolean> {
  const db = await getVaultDb();
  const record = await db.get(STORE_NAME, provider);
  return !!record;
}

/**
 * Deletes the stored encrypted key for a provider.
 */
export async function deleteStoredKey(provider: 'gemini' | 'openai' | 'groq'): Promise<void> {
  const db = await getVaultDb();
  await db.delete(STORE_NAME, provider);
}
