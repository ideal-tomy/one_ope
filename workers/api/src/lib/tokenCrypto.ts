const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function aesKey(secret: string): Promise<CryptoKey> {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(secret));
  return crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export function tokenSecret(env: {
  GMAIL_TOKEN_KEY?: string;
  SESSION_SECRET?: string;
}): string | null {
  const key = env.GMAIL_TOKEN_KEY?.trim() || env.SESSION_SECRET?.trim();
  return key || null;
}

export async function encryptSecret(plain: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await aesKey(secret),
    encoder.encode(plain),
  );
  const packed = new Uint8Array(iv.length + cipher.byteLength);
  packed.set(iv, 0);
  packed.set(new Uint8Array(cipher), iv.length);
  return bytesToBase64(packed);
}

export async function decryptSecret(packedB64: string, secret: string): Promise<string> {
  const packed = base64ToBytes(packedB64);
  const iv = packed.subarray(0, 12);
  const cipher = packed.subarray(12);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await aesKey(secret), cipher);
  return decoder.decode(plain);
}
