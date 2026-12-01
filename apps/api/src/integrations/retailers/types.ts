// Retailer-neutral grocery handoff models (M7).
// Privacy rule: internal records may reference clientId for scoping and
// caching, but NOTHING outside ingredient names/quantities/units (plus a
// narrow locale hint) is ever serialized into a provider payload.
// Allergies, diagnoses, notes, emails, names and account IDs never leave.
export interface ShoppingListItem {
  /** Stable internal ingredient id (DB). Never sent to the provider. */
  ingredientId: string;
  /** Display/product name, e.g. 'White rice'. Sent as the line-item name. */
  name: string;
  /** Net quantity after pantry deductions. Must be > 0 to be shoppable. */
  quantity: number;
  /** Our canonical unit (e.g. 'g', 'cup', 'each'). Mapped, never sent raw. */
  unit: string;
}

export interface ShoppingListRequest {
  /** Internal scoping only. Excluded from provider payloads. */
  clientId: string;
  /** Assigned plan/version this list derives from (ids stay internal). */
  planId: string;
  programVersionId: string;
  /** Inclusive day range within the program (1-based). */
  fromDay: number;
  toDay: number;
  householdSize: number;
  /** BCP-47 locale for the shopping page ('en' | 'es'). */
  locale: string;
  /** Pantry state hash (caller-computed) so pantry edits bust the cache. */
  pantryHash: string;
  /** Recipe revision ids backing the list (substitutions change this). */
  recipeRevisionIds: string[];
  items: ShoppingListItem[];
}

export interface ShoppingListResult {
  ok: boolean;
  /** Validated HTTPS Instacart URL, present only when ok. */
  url?: string;
  /** Items dropped before the provider call (qty <= 0, bad units...). */
  excluded: Array<{ ingredientId: string; reason: string }>;
  /** Provider runs skipped because of a cache hit. */
  cached?: boolean;
  /** Normalized item count actually sent. */
  sentCount?: number;
  code?: string;
  message?: string;
}

/** Minimal executor surface; the real Composio SDK call is wired in M7.2.
 *  Tests inject fakes — never a live client. */
export type ProviderExecutor = (
  tool: string,
  args: Record<string, unknown>,
) => Promise<{ data?: unknown; successful?: boolean; error?: unknown }>;
