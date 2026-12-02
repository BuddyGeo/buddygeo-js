import assert from 'node:assert/strict';
import test from 'node:test';

import { BuddyGeoApiError, BuddyGeoClient } from '../dist/index.mjs';

function mockFetch(handler) {
  return async (url, init) => {
    const res = await handler(String(url), init ?? {});
    return new Response(JSON.stringify(res.body ?? {}), {
      status: res.status ?? 200,
      headers: {
        'Content-Type': 'application/json',
        ...(res.headers ?? {}),
      },
    });
  };
}

test('requires non-empty apiKey', () => {
  assert.throws(() => new BuddyGeoClient({ apiKey: '   ' }), /requires an `apiKey`/);
});

test('search sends X-API-Key, query params, and captures credit meta headers', async () => {
  let capturedUrl = '';
  let capturedHeaders = {};
  const client = new BuddyGeoClient({
    apiKey: 'bg_live_test123',
    baseUrl: 'https://api.example.test/',
    fetch: mockFetch((url, init) => {
      capturedUrl = url;
      capturedHeaders = init.headers;
      return {
        status: 200,
        headers: {
          'X-Request-Id': 'req_abc',
          'X-Credits-Charged': '1',
          'X-Credits-Remaining': '2499',
        },
        body: { results: [{ lat: 43.6426, lon: -79.3871 }] },
      };
    }),
  });

  const data = await client.search({
    q: '290 Bremner Blvd',
    country: 'ca',
    limit: 3,
    aiRepair: true,
  });

  assert.equal(
    capturedUrl,
    'https://api.example.test/v1/search?q=290+Bremner+Blvd&limit=3&country=ca&ai_repair=true',
  );
  assert.equal(capturedHeaders['X-API-Key'], 'bg_live_test123');
  assert.equal(data.results[0].lat, 43.6426);
  assert.equal(client.lastMeta?.requestId, 'req_abc');
  assert.equal(client.lastMeta?.creditsCharged, 1);
  assert.equal(client.lastMeta?.creditsRemaining, 2499);
});

test('cleanGeocode, ask, isochrone, matrix, nearbyPlaces, and batch submit send expected payloads', async () => {
  const calls = [];
  const client = new BuddyGeoClient({
    apiKey: 'bg_live_test123',
    fetch: mockFetch((url, init) => {
      calls.push({
        url,
        method: init.method,
        headers: init.headers,
        body: init.body ? JSON.parse(init.body) : null,
      });
      return { status: 200, body: { ok: true } };
    }),
  });

  await client.cleanGeocode({ q: 'Attn Sarah, 290 bremnr blvd', country: 'ca' });
  await client.ask({ question: 'Within 15 min drive?', points: [{ id: '1', address: '40 Bay St' }] });
  await client.isochrone({ origin: { lat: 43.64, lon: -79.38 }, minutes: [10, 15] });
  await client.matrix({ sources: [{ lat: 43.64, lon: -79.38 }], targets: [{ lat: 43.65, lon: -79.39 }] });
  await client.nearbyPlaces({ lat: 43.64, lon: -79.38, radiusM: 500, category: 'food', limit: 5 });
  await client.submitBatch({
    name: 'Test Batch',
    aiRepairEnabled: true,
    maxAiActions: 50,
    rows: [{ id: 'r1', address: '100 Queen St W' }],
  });
  await client.getUsage();

  assert.equal(calls.length, 7);
  assert.equal(calls[0].url, 'https://www.buddygeo.com/v1/ai/clean-geocode');
  assert.equal(calls[0].body.q, 'Attn Sarah, 290 bremnr blvd');
  assert.equal(calls[1].url, 'https://www.buddygeo.com/v1/ai/ask');
  assert.equal(calls[2].url, 'https://www.buddygeo.com/v1/isochrone');
  assert.deepEqual(calls[2].body.minutes, [10, 15]);
  assert.equal(calls[3].url, 'https://www.buddygeo.com/v1/matrix');
  assert.equal(
    calls[4].url,
    'https://www.buddygeo.com/v1/places/nearby?lat=43.64&lon=-79.38&radius_m=500&category=food&limit=5',
  );
  assert.equal(calls[5].url, 'https://www.buddygeo.com/v1/batch');
  assert.equal(calls[5].body.direction, 'address');
  assert.equal(calls[5].body.ai_repair_enabled, true);
  assert.ok(calls[5].headers['Idempotency-Key'].startsWith('sdk-'));
  assert.equal(calls[6].url, 'https://www.buddygeo.com/v1/usage');
});

test('maps API error responses to BuddyGeoApiError with retry_after_s and code', async () => {
  const client = new BuddyGeoClient({
    apiKey: 'bg_live_test123',
    fetch: mockFetch(() => ({
      status: 429,
      headers: { 'Retry-After': '2', 'X-Request-Id': 'req_rl' },
      body: {
        request_id: 'req_rl',
        error: {
          code: 'rate_limited',
          message: 'Rate limit exceeded.',
          next_step: 'Retry after 2 seconds.',
          retry_after_s: 2,
        },
      },
    })),
  });

  await assert.rejects(
    () => client.search({ q: 'Toronto' }),
    (err) => {
      assert.ok(err instanceof BuddyGeoApiError);
      assert.equal(err.status, 429);
      assert.equal(err.code, 'rate_limited');
      assert.equal(err.requestId, 'req_rl');
      assert.equal(err.retryAfterSeconds, 2);
      assert.equal(err.nextStep, 'Retry after 2 seconds.');
      return true;
    },
  );
});
