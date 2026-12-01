// Retailer integration entry point (M7).
// The Composio/Instacart handoff is DISABLED unless explicitly enabled:
//   COMPOSIO_INSTACART_ENABLED=true   (server env only, never the client)
export function retailerHandoffEnabled(provider = 'instacart'): boolean {
  if (provider !== 'instacart') return false;
  return process.env.COMPOSIO_INSTACART_ENABLED === 'true';
}

export * from './types.js';
export * from './instacart.js';
