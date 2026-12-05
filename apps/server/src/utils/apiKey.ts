import crypto from 'node:crypto';

/**
 * Genera una API Key única y criptográficamente segura para autenticar un juego de Roblox.
 */
export function generateGameApiKey(): string {
  return `tk_${crypto.randomBytes(24).toString('hex')}`;
}
