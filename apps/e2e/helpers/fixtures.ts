// Fixture flows that mirror real customer actions through the API.
import type { APIRequestContext } from '@playwright/test';

/** Mock-purchase a package version and simulate the staging webhook (mirrors the UI svc-choose/svc-simpay flow). */
export async function mockPurchase(api: APIRequestContext, packageVersionId: string): Promise<{ order_id: string }> {
  const co = await api.post('/api/v1/billing/checkout', { data: { package_version_id: packageVersionId } });
  if (!co.ok()) throw new Error('fixture checkout failed: ' + co.status());
  const order = (await co.json()) as { data: { order_id: string; session_id: string } };
  const evt = {
    id: 'evt_fixture_' + Date.now() + Math.floor(Math.random() * 1e6),
    type: 'checkout.session.completed',
    data: { object: { id: order.data.session_id, metadata: { order_id: order.data.order_id } } },
  };
  const w = await api.post('/api/v1/webhooks/stripe', { data: evt });
  if (!w.ok()) throw new Error('fixture simulate failed: ' + w.status());
  return { order_id: order.data.order_id };
}

/** Book the first available paid slot from a slots response (iterates on 409). */
export async function bookFirstPaid(
  api: APIRequestContext,
  providerId: string,
  from: string,
  to: string,
  durationMin: number,
): Promise<string> {
  const slots = await api.get(
    `/api/v1/me/consultations/slots?provider_id=${providerId}&from=${from}&to=${to}&duration_min=${durationMin}`,
  );
  if (!slots.ok()) throw new Error('fixture slots failed: ' + slots.status());
  const list = ((await slots.json()) as { data: { slots: { start_utc: string }[] } }).data.slots;
  if (!list.length) throw new Error('no fixture slots');
  for (const s of list) {
    const bk = await api.post('/api/v1/me/consultations/appointments', {
      data: {
        provider_id: providerId,
        start_utc: s.start_utc,
        duration_min: durationMin,
        kind: 'paid',
        idempotency_key: crypto.randomUUID(),
      },
    });
    if (bk.ok()) return ((await bk.json()) as { data: { id: string } }).data.id;
  }
  throw new Error('fixture booking failed on all slots');
}
