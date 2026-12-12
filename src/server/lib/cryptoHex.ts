/**
 * Canonical hexadecimal byte decoder used by HMAC signature verifiers
 * (GitHub App webhooks and Trigger.dev internal requests).
 */
export function hexBytes(hex: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) =>
    Number.parseInt(pair, 16),
  );
}
