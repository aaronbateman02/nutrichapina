// Retailer integration entry point (M7).
// The Composio/Instacart handoff is DISABLED unless explicitly enabled:
//   COMPOSIO_INSTACART_ENABLED=true   (server env only, never the client)
// The Walmart no-auth handoff is DISABLED unless explicitly enabled:
//   WALMART_HANDOFF_ENABLED=true      (server env only, never the client)
export function retailerHandoffEnabled(provider = 'instacart'): boolean {
  if (provider === 'instacart') return process.env.COMPOSIO_INSTACART_ENABLED === 'true';
  if (provider === 'walmart') return process.env.WALMART_HANDOFF_ENABLED === 'true';
  return false;
}

export * from './types.js';
export * from './instacart.js';
export * from './walmart.js';
