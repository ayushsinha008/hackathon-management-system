export interface PassPayload {
  version: 1;
  eventId: string;
  participantId: string;
  issuedAt: number;
  expiresAt: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function canonicalPayload(payload: PassPayload): string {
  return JSON.stringify({
    eventId: payload.eventId,
    expiresAt: payload.expiresAt,
    issuedAt: payload.issuedAt,
    participantId: payload.participantId,
    version: payload.version,
  });
}

/**
 * ECDSA P-256 signed passes. The scanner caches only the public key, so it can
 * verify a pass with campus Wi-Fi down; the private key never leaves the server.
 */
export async function signPass(payload: PassPayload, privateKey: CryptoKey): Promise<string> {
  const body = toBase64Url(encoder.encode(canonicalPayload(payload)));
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    encoder.encode(body),
  );
  return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function verifyPass(
  token: string,
  publicKey: CryptoKey,
  expectedEventId: string,
  now = new Date(),
): Promise<PassPayload> {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra) throw new Error("Malformed pass");

  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    fromBase64Url(signature),
    encoder.encode(body),
  );
  if (!valid) throw new Error("Invalid pass signature");

  const payload = JSON.parse(decoder.decode(fromBase64Url(body))) as PassPayload;
  if (payload.version !== 1 || payload.eventId !== expectedEventId) {
    throw new Error("Pass belongs to another event");
  }
  if (payload.expiresAt <= now.getTime()) throw new Error("Pass has expired");
  return payload;
}
