import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";

import { ShipsgoProvider } from "../tracking/providers/shipsgo-provider";
import { isPublicTrackingEnabled } from "../tracking/config";
import { performTrackingLookup } from "../tracking/service";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const KOREA_TO_EGYPT_SHIPMENT = {
  id: 5001,
  reference: "MSKU1234565",
  booking_number: "KRBKG2026001",
  container_number: "MSKU1234565",
  container_count: 1,
  carrier: { scac: "ONEY", name: "ONE" },
  status: "SAILING",
  route: {
    port_of_loading: {
      location: {
        code: "KRPUS",
        name: "BUSAN",
        timezone: "Asia/Seoul",
        country: { code: "KR", name: "South Korea" },
      },
      date_of_loading: "2026-04-02T14:00:00+09:00",
      date_of_loading_initial: "2026-04-02T14:00:00+09:00",
    },
    ts_count: 1,
    port_of_discharge: {
      location: {
        code: "EGALY",
        name: "ALEXANDRIA",
        timezone: "Africa/Cairo",
        country: { code: "EG", name: "Egypt" },
      },
      date_of_discharge: "2026-04-28T10:00:00+02:00",
      date_of_discharge_initial: "2026-04-27T10:00:00+02:00",
      date_of_discharge_predicted: "2026-04-29T06:00:00+02:00",
    },
    transit_time: 26,
    transit_percentage: 62,
  },
  containers: [
    {
      number: "MSKU1234565",
      status: "SAILING",
      size: 40,
      type: "HC",
      movements: [
        // Deliberately out of chronological order to verify sorting
        {
          event: "ARRV",
          status: "EST",
          location: {
            code: "EGALY",
            name: "ALEXANDRIA",
            timezone: "Africa/Cairo",
            country: { code: "EG", name: "Egypt" },
          },
          vessel: { name: "ONE APUS", imo: 9806079 },
          voyage: "012W",
          timestamp: "2026-04-28T10:00:00+02:00",
        },
        {
          event: "GTIN",
          status: "ACT",
          location: {
            code: "KRPUS",
            name: "BUSAN",
            timezone: "Asia/Seoul",
            country: { code: "KR", name: "South Korea" },
          },
          vessel: null,
          voyage: null,
          timestamp: "2026-03-31T08:30:00+09:00",
        },
        {
          event: "DEPA",
          status: "ACT",
          location: {
            code: "KRPUS",
            name: "BUSAN",
            timezone: "Asia/Seoul",
            country: { code: "KR", name: "South Korea" },
          },
          vessel: { name: "ONE APUS", imo: 9806079 },
          voyage: "012W",
          timestamp: "2026-04-02T14:00:00+09:00",
        },
      ],
    },
  ],
  created_at: "2026-03-31 00:00:00",
  updated_at: "2026-04-15 12:00:00",
  checked_at: "2026-04-15 12:30:00",
  discarded_at: null,
};

const KOREA_TO_EGYPT_GEOJSON = {
  message: "SUCCESS",
  geojson: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [129.0756, 35.1796] },
        properties: {
          status: "PAST",
          location: {
            code: "KRPUS",
            name: "BUSAN",
            country: { code: "KR", name: "South Korea" },
          },
        },
      },
      {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: [
            [129.0756, 35.1796],
            [103.8198, 1.3521],
            [29.9187, 31.2001],
          ],
        },
        properties: {
          status: "CURRENT",
          vessel: { name: "ONE APUS", imo: 9806079 },
          voyage: "012W",
          current: { index: 1, coordinates: [65.5, 14.2] },
        },
      },
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [29.9187, 31.2001] },
        properties: {
          status: "FUTURE",
          location: {
            code: "EGALY",
            name: "ALEXANDRIA",
            country: { code: "EG", name: "Egypt" },
          },
        },
      },
    ],
  },
};

describe("ShipsGo tracking configuration", () => {
  it("enables public tracking when either SHIPSGO_API_TOKEN or SEARATES_API_KEY is set", () => {
    const prevShipsgo = process.env.SHIPSGO_API_TOKEN;
    const prevSearates = process.env.SEARATES_API_KEY;
    try {
      delete process.env.SHIPSGO_API_TOKEN;
      delete process.env.SEARATES_API_KEY;
      assert.equal(isPublicTrackingEnabled(), false);

      process.env.SHIPSGO_API_TOKEN = "test-token";
      assert.equal(isPublicTrackingEnabled(), true);

      delete process.env.SHIPSGO_API_TOKEN;
      process.env.SEARATES_API_KEY = "test-searates";
      assert.equal(isPublicTrackingEnabled(), true);
    } finally {
      if (prevShipsgo !== undefined) process.env.SHIPSGO_API_TOKEN = prevShipsgo;
      else delete process.env.SHIPSGO_API_TOKEN;
      if (prevSearates !== undefined) process.env.SEARATES_API_KEY = prevSearates;
      else delete process.env.SEARATES_API_KEY;
    }
  });
});

describe("ShipsgoProvider — deduplication, mapping, and error handling", () => {
  it("reuses an existing shipment from GET /ocean/shipments without calling POST and maps Korea->Egypt route + GeoJSON", async () => {
    const calls: Array<{ method: string; url: string; token: string | null }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method || "GET";
      const headers = new Headers(init?.headers);
      calls.push({ method, url, token: headers.get("X-Shipsgo-User-Token") });

      if (method === "GET" && url.includes("/ocean/shipments?")) {
        return jsonResponse({
          message: "SUCCESS",
          shipments: [{ id: 5001, container_number: "MSKU1234565", reference: "MSKU1234565", discarded_at: null }],
        });
      }
      if (method === "GET" && url.endsWith("/ocean/shipments/5001")) {
        return jsonResponse({ message: "SUCCESS", shipment: KOREA_TO_EGYPT_SHIPMENT });
      }
      if (method === "GET" && url.endsWith("/ocean/shipments/5001/geojson")) {
        return jsonResponse(KOREA_TO_EGYPT_GEOJSON);
      }
      throw new Error(`Unexpected call: ${method} ${url}`);
    }) as typeof fetch;

    const provider = new ShipsgoProvider({ apiKey: "sg_secret_token_123", pollDelayMs: 0 });
    const res = await provider.lookup({ number: "MSKU1234565", type: "container" });

    // Verified auth header and zero POST duplicate calls
    assert.equal(calls.some((c) => c.method === "POST"), false);
    assert.equal(calls.length, 3);
    for (const c of calls) {
      assert.equal(c.token, "sg_secret_token_123");
      assert.equal(c.url.includes("sg_secret_token_123"), false);
    }

    assert.equal(res.status, "success");
    assert.equal(res.dataSource, "shipsgo");
    assert.deepEqual(res.carrier, { name: "ONE", code: "ONEY" });
    assert.equal(res.vessel?.name, "ONE APUS");
    assert.equal(res.vessel?.imo, 9806079);
    assert.equal(res.voyage, "012W");
    assert.equal(res.containerNumber, "MSKU1234565");
    assert.equal(res.containerType, "40' HC");

    // Chronological events + actual vs planned
    assert.equal(res.events.length, 3);
    assert.equal(res.events[0].description, "Gate In");
    assert.equal(res.events[0].isActual, true);
    assert.equal(res.events[1].description, "Vessel Departed");
    assert.equal(res.events[1].isActual, true);
    assert.equal(res.events[2].description, "Vessel Arrived");
    assert.equal(res.events[2].isActual, false);

    // GeoJSON coordinates swapped from [lng, lat] to { latitude, longitude }
    assert.equal(res.route?.originPort?.code, "KRPUS");
    assert.equal(res.route?.originPort?.latitude, 35.1796);
    assert.equal(res.route?.originPort?.longitude, 129.0756);
    assert.equal(res.route?.destinationPort?.code, "EGALY");
    assert.equal(res.route?.waypoints.length, 2);
    assert.equal(res.lastPosition?.latitude, 14.2);
    assert.equal(res.lastPosition?.longitude, 65.5);
    assert.equal(res.isDepartureActual, true);
    assert.equal(res.isArrivalActual, false);
    assert.ok(res.eta);
  });

  it("creates tracking for B/L and booking numbers using booking_number + reference when not already listed", async () => {
    const postedBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method || "GET";
      if (method === "GET" && url.includes("/ocean/shipments?")) {
        return jsonResponse({ message: "SUCCESS", shipments: [] });
      }
      if (method === "POST" && url.endsWith("/ocean/shipments")) {
        postedBodies.push(JSON.parse(String(init?.body)));
        return jsonResponse({ message: "SUCCESS", shipment: { id: 6001 } });
      }
      if (method === "GET" && url.endsWith("/ocean/shipments/6001")) {
        return jsonResponse({ message: "SUCCESS", shipment: KOREA_TO_EGYPT_SHIPMENT });
      }
      if (method === "GET" && url.endsWith("/ocean/shipments/6001/geojson")) {
        return jsonResponse({ message: "NOT_FOUND" }, 404);
      }
      throw new Error(`Unexpected call: ${method} ${url}`);
    }) as typeof fetch;

    const provider = new ShipsgoProvider({ apiKey: "sg_token", pollDelayMs: 0 });

    const blRes = await provider.lookup({ number: "ONEYSEL26001234", type: "bill_of_lading" });
    assert.equal(blRes.status, "success_text_only");
    assert.equal(blRes.events.length, 3);

    const bkgRes = await provider.lookup({ number: "BK2026991", type: "booking" });
    assert.equal(bkgRes.status, "success_text_only");
    assert.equal(bkgRes.events.length, 3);

    assert.deepEqual(postedBodies[0], {
      booking_number: "ONEYSEL26001234",
      reference: "ONEYSEL26001234",
    });
    assert.deepEqual(postedBodies[1], {
      booking_number: "BK2026991",
      reference: "BK2026991",
    });
  });

  it("maps 401 auth_error, 402 credits exhausted, 404 not_found, 429 rate_limited, 422 invalid_number, and timeout", async () => {
    const provider = new ShipsgoProvider({ apiKey: "sg_token", pollDelayMs: 0, timeoutMs: 200 });

    // 401 -> auth_error
    globalThis.fetch = (async () => jsonResponse({ message: "INVALID_TOKEN" }, 401)) as typeof fetch;
    const authRes = await provider.lookup({ number: "MSKU1234565", type: "container" });
    assert.equal(authRes.status, "auth_error");
    assert.ok(authRes.userMessage);

    // 402 -> provider_error with exact Arabic credits message
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if ((init?.method || "GET") === "GET" && url.includes("/ocean/shipments?")) {
        return jsonResponse({ message: "SUCCESS", shipments: [] });
      }
      return jsonResponse({ message: "NOT_ENOUGH_CREDITS" }, 402);
    }) as typeof fetch;
    const creditsRes = await provider.lookup({ number: "MSKU1234565", type: "container" });
    assert.equal(creditsRes.status, "provider_error");
    assert.equal(
      creditsRes.userMessage,
      "تم استهلاك رصيد التتبع، جرّب لاحقاً أو تواصل معنا",
    );

    // 429 -> rate_limited
    globalThis.fetch = (async () => jsonResponse({ message: "TOO_MANY_REQUESTS" }, 429)) as typeof fetch;
    const rateRes = await provider.lookup({ number: "MSKU1234565", type: "container" });
    assert.equal(rateRes.status, "rate_limited");

    // 422 -> invalid_number
    globalThis.fetch = (async () => jsonResponse({ message: "VALIDATION_ERROR" }, 422)) as typeof fetch;
    const invalidRes = await provider.lookup({ number: "MSKU1234565", type: "container" });
    assert.equal(invalidRes.status, "invalid_number");

    // UNTRACKED -> not_found
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if ((init?.method || "GET") === "GET" && url.includes("/ocean/shipments?")) {
        return jsonResponse({ message: "SUCCESS", shipments: [{ id: 7001, container_number: "MSKU1234565" }] });
      }
      return jsonResponse({
        message: "SUCCESS",
        shipment: { id: 7001, container_number: "MSKU1234565", status: "UNTRACKED", containers: [], route: null },
      });
    }) as typeof fetch;
    const untrackedRes = await provider.lookup({ number: "MSKU1234565", type: "container" });
    assert.equal(untrackedRes.status, "not_found");

    // Pending (INPROGRESS with 0 events) -> provider_error, NOT success
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if ((init?.method || "GET") === "GET" && url.includes("/ocean/shipments?")) {
        return jsonResponse({ message: "SUCCESS", shipments: [{ id: 7002, container_number: "MSKU1234565" }] });
      }
      if (url.endsWith("/geojson")) {
        return jsonResponse({ message: "NOT_FOUND" }, 404);
      }
      return jsonResponse({
        message: "SUCCESS",
        shipment: { id: 7002, container_number: "MSKU1234565", status: "INPROGRESS", containers: [], route: null },
      });
    }) as typeof fetch;
    const pendingRes = await provider.lookup({ number: "MSKU1234565", type: "container" });
    assert.equal(pendingRes.status, "provider_error");
    assert.notEqual(pendingRes.status, "success");

    // Timeout -> timeout
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    }) as typeof fetch;
    const timeoutRes = await provider.lookup({ number: "MSKU1234565", type: "container" });
    assert.equal(timeoutRes.status, "timeout");
  });

  it("selects ShipsgoProvider in performTrackingLookup when SHIPSGO_API_TOKEN is set", async () => {
    const prevShipsgo = process.env.SHIPSGO_API_TOKEN;
    const prevSearates = process.env.SEARATES_API_KEY;
    try {
      process.env.SHIPSGO_API_TOKEN = "live_token_test";
      delete process.env.SEARATES_API_KEY;

      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const method = init?.method || "GET";
        if (method === "GET" && url.includes("/ocean/shipments?")) {
          return jsonResponse({
            message: "SUCCESS",
            shipments: [
              {
                id: 5001,
                container_number: "MSKU1234565",
                booking_number: "KRBKG2026001",
                reference: "KRBKG2026001",
              },
            ],
          });
        }
        if (method === "GET" && url.endsWith("/ocean/shipments/5001")) {
          return jsonResponse({
            message: "SUCCESS",
            shipment: { ...KOREA_TO_EGYPT_SHIPMENT, container_number: "TCNU1234567" },
          });
        }
        if (method === "GET" && url.endsWith("/ocean/shipments/5001/geojson")) {
          return jsonResponse(KOREA_TO_EGYPT_GEOJSON);
        }
        throw new Error(`Unexpected call: ${method} ${url}`);
      }) as typeof fetch;

      // Invalid check-digit container fails before calling ShipsGo
      const badContainer = await performTrackingLookup(
        { number: "MSKU1234560", type: "container" },
        { clientIp: "10.0.0.10" },
      );
      assert.equal(badContainer.status, "invalid_number");

      // Valid B/L routes through ShipsGo
      const blResult = await performTrackingLookup(
        { number: "KRBKG2026001", type: "bill_of_lading" },
        { clientIp: "10.0.0.11" },
      );
      assert.equal(blResult.status, "success");
      assert.equal(blResult.dataSource, "shipsgo");
    } finally {
      if (prevShipsgo !== undefined) process.env.SHIPSGO_API_TOKEN = prevShipsgo;
      else delete process.env.SHIPSGO_API_TOKEN;
      if (prevSearates !== undefined) process.env.SEARATES_API_KEY = prevSearates;
      else delete process.env.SEARATES_API_KEY;
    }
  });
});
