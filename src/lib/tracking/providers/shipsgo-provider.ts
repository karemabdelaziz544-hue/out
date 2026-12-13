/**
 * ShipsGo Ocean Container Tracking Provider (v2)
 *
 * Integration with ShipsGo Ocean API v2.
 * Base URL: https://api.shipsgo.com/v2
 *
 * Supports: Container Numbers, Bill of Lading (MBL), Booking Numbers.
 * Authentication: X-Shipsgo-User-Token request header (server-side only).
 *
 * Flow:
 * 1. Check GET /ocean/shipments for an existing shipment matching the identifier
 *    (container_number / booking_number / reference) to avoid duplicate credits.
 * 2. If not found, create via POST /ocean/shipments (reusing id on 409 ALREADY_EXISTS).
 * 3. Fetch full shipment details via GET /ocean/shipments/{shipment_id}.
 * 4. Fetch route geometry via GET /ocean/shipments/{shipment_id}/geojson.
 * 5. Normalize into unified TrackingResult.
 */

import type { TrackingProviderAdapter } from "./tracking-adapter";
import type {
  TrackingResult,
  TrackingLookupRequest,
  TrackingProviderConfig,
  TrackingEvent,
  TrackingPort,
  TrackingVessel,
  TrackingRoute,
  TrackingIdentifierType,
} from "../types";

const SHIPSGO_BASE_URL = "https://api.shipsgo.com/v2";
const DEFAULT_TIMEOUT_MS = 15_000;
const NEW_SHIPMENT_POLL_DELAY_MS = 1_500;
const MIN_REMAINING_FOR_POLL_MS = 4_000;

const SHIPSGO_CREDITS_EXHAUSTED_MESSAGE =
  "تم استهلاك رصيد التتبع، جرّب لاحقاً أو تواصل معنا";

const SCAC_PATTERN = /^(SG_)?[A-Z0-9]{4}$/;

/** Standard maritime milestone labels for ShipsGo v2 movement event codes */
const MOVEMENT_DESCRIPTIONS: Record<string, string> = {
  EMSH: "Empty to Shipper",
  GTIN: "Gate In",
  LOAD: "Loaded on Vessel",
  DEPA: "Vessel Departed",
  ARRV: "Vessel Arrived",
  DISC: "Container Discharged",
  GTOT: "Gate Out",
  EMRT: "Empty Container Returned",
};

// ─── ShipsGo v2 API Types ─────────────────────────────────────────────────────

interface ShipsgoCountry {
  code?: string | null;
  name?: string | null;
}

interface ShipsgoLocation {
  code?: string | null;
  name?: string | null;
  timezone?: string | null;
  country?: ShipsgoCountry | null;
}

interface ShipsgoCarrier {
  scac?: string | null;
  name?: string | null;
}

interface ShipsgoVessel {
  name?: string | null;
  imo?: number | null;
}

interface ShipsgoMovement {
  event?: string | null;
  status?: "ACT" | "EST" | string | null;
  location?: ShipsgoLocation | null;
  vessel?: ShipsgoVessel | null;
  voyage?: string | null;
  timestamp?: string | null;
}

interface ShipsgoContainer {
  number?: string | null;
  status?: string | null;
  size?: number | null;
  type?: string | null;
  movements?: ShipsgoMovement[] | null;
}

interface ShipsgoRoute {
  port_of_loading?: {
    location?: ShipsgoLocation | null;
    date_of_loading?: string | null;
    date_of_loading_initial?: string | null;
  } | null;
  ts_count?: number | null;
  port_of_discharge?: {
    location?: ShipsgoLocation | null;
    date_of_discharge?: string | null;
    date_of_discharge_initial?: string | null;
    date_of_discharge_predicted?: string | null;
  } | null;
  transit_time?: number | null;
  transit_percentage?: number | null;
}

interface ShipsgoShipmentShort {
  id: number;
  reference?: string | null;
  booking_number?: string | null;
  container_number?: string | null;
  discarded_at?: string | null;
}

interface ShipsgoShipment extends ShipsgoShipmentShort {
  container_count?: number | null;
  carrier?: ShipsgoCarrier | null;
  status?: string | null;
  route?: ShipsgoRoute | null;
  containers?: ShipsgoContainer[] | null;
  created_at?: string | null;
  updated_at?: string | null;
  checked_at?: string | null;
}

interface ShipsgoGeoJsonPointFeature {
  type?: string;
  geometry?: {
    type?: "Point";
    coordinates?: [number, number]; // [lng, lat]
  };
  properties?: {
    status?: "PAST" | "CURRENT" | "FUTURE" | string;
    location?: ShipsgoLocation | null;
  };
}

interface ShipsgoGeoJsonLineStringFeature {
  type?: string;
  geometry?: {
    type?: "LineString";
    coordinates?: Array<[number, number]>;
  };
  properties?: {
    status?: "PAST" | "CURRENT" | "FUTURE" | string;
    vessel?: ShipsgoVessel | null;
    voyage?: string | null;
    current?: {
      index?: number;
      coordinates?: [number, number]; // [lng, lat]
    } | null;
  };
}

type ShipsgoGeoJsonFeature =
  | ShipsgoGeoJsonPointFeature
  | ShipsgoGeoJsonLineStringFeature;

interface ShipsgoGeoJsonResponse {
  message?: string;
  geojson?: {
    type?: string;
    features?: ShipsgoGeoJsonFeature[];
  } | null;
}

export interface ShipsgoProviderConfig extends TrackingProviderConfig {
  /** Optional delay before re-checking a freshly created shipment (defaults to 1500ms; 0 disables) */
  pollDelayMs?: number;
}

// ─── Internal Helpers ─────────────────────────────────────────────────────────

function normalizeId(value: string | null | undefined): string {
  if (!value) return "";
  return value.trim().toUpperCase().replace(/[\s-]+/g, "");
}

function isFiniteCoordPair(coords: unknown): coords is [number, number] {
  return (
    Array.isArray(coords) &&
    coords.length >= 2 &&
    typeof coords[0] === "number" &&
    typeof coords[1] === "number" &&
    Number.isFinite(coords[0]) &&
    Number.isFinite(coords[1]) &&
    coords[1] >= -90 &&
    coords[1] <= 90 &&
    coords[0] >= -180 &&
    coords[0] <= 180
  );
}

/**
 * Normalize ShipsGo timestamps to ISO 8601.
 * ShipsGo returns ISO strings with offsets for movements/routes, and
 * "YYYY-MM-DD HH:mm:ss" (UTC) for created_at / updated_at / checked_at.
 */
function toIsoTimestamp(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;

  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(" ", "T")}Z`
    : trimmed;

  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

function toTrackingPort(
  location: ShipsgoLocation | null | undefined,
  coordsByCode?: Map<string, { latitude: number; longitude: number }>,
  explicitCoords?: { latitude: number; longitude: number },
): TrackingPort | undefined {
  if (!location?.name && !location?.code) return undefined;
  const code = location.code?.trim().toUpperCase() || undefined;
  const coords = explicitCoords ?? (code ? coordsByCode?.get(code) : undefined);

  return {
    name: (location.name || location.code || "").trim(),
    code,
    country: location.country?.code?.trim() || location.country?.name?.trim() || undefined,
    latitude: coords?.latitude,
    longitude: coords?.longitude,
  };
}

function formatContainerType(container: ShipsgoContainer): string | undefined {
  const size = typeof container.size === "number" && container.size > 0 ? `${container.size}'` : "";
  const type = container.type?.trim() || "";
  const combined = [size, type].filter(Boolean).join(" ").trim();
  return combined || undefined;
}

class ShipsgoHttpError extends Error {
  readonly status: number;
  readonly apiMessage?: string;

  constructor(status: number, apiMessage?: string) {
    super(`ShipsGo HTTP ${status}`);
    this.status = status;
    this.apiMessage = apiMessage;
  }
}

class ShipsgoTimeoutError extends Error {
  constructor() {
    super("ShipsGo request timed out");
  }
}

// ─── Provider Implementation ──────────────────────────────────────────────────

export class ShipsgoProvider implements TrackingProviderAdapter {
  readonly name = "ShipsGo";
  private apiToken: string | undefined;
  private baseUrl: string;
  private timeoutMs: number;
  private pollDelayMs: number;

  constructor(config: ShipsgoProviderConfig = {}) {
    const rawToken =
      config.apiKey !== undefined ? config.apiKey : process.env.SHIPSGO_API_TOKEN;
    this.apiToken = typeof rawToken === "string" ? rawToken.trim() : undefined;
    this.baseUrl = (config.baseUrl || SHIPSGO_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT_MS;
    this.pollDelayMs =
      config.pollDelayMs !== undefined
        ? config.pollDelayMs
        : NEW_SHIPMENT_POLL_DELAY_MS;
  }

  isAvailable(): boolean {
    return typeof this.apiToken === "string" && this.apiToken.length > 0;
  }

  async lookup(request: TrackingLookupRequest): Promise<TrackingResult> {
    const identifierType: TrackingIdentifierType = request.type || "unknown";
    const baseResult: Omit<TrackingResult, "status" | "userMessage"> = {
      trackingNumber: request.number,
      identifierType,
      events: [],
      dataSource: "shipsgo",
      isDemo: false,
    };

    if (!this.isAvailable()) {
      console.error(
        "[tracking/shipsgo] SHIPSGO_API_TOKEN is not configured in environment variables; returning service unavailable to client.",
        { trackingNumber: request.number, identifierType },
      );
      return {
        ...baseResult,
        status: "no_api_key",
        userMessage: "الخدمة غير متاحة حالياً، حاول لاحقاً",
      };
    }

    const deadline = Date.now() + this.timeoutMs;

    try {
      // 1. Check existing shipments first to avoid creating duplicates
      let shipmentId = await this.findExistingShipmentId(
        request.number,
        identifierType,
        deadline,
      );
      let createdNow = false;

      // 2. Create only when no existing shipment matches
      if (shipmentId === null) {
        const created = await this.createShipment(request, identifierType, deadline);
        shipmentId = created.id;
        createdNow = created.createdNow;
      }

      // 3. Fetch full shipment details
      let shipment = await this.fetchShipmentDetails(shipmentId, deadline);

      // 4. If newly created and carrier data is still being fetched, re-check once within budget
      if (
        createdNow &&
        this.pollDelayMs > 0 &&
        this.isPendingCarrierFetch(shipment) &&
        deadline - Date.now() >= MIN_REMAINING_FOR_POLL_MS
      ) {
        await this.sleepWithDeadline(this.pollDelayMs, deadline);
        shipment = await this.fetchShipmentDetails(shipmentId, deadline);
      }

      // 5. Fetch GeoJSON route geometry when shipment is not untracked
      let geojson: ShipsgoGeoJsonResponse["geojson"] = null;
      if (shipment.status !== "UNTRACKED") {
        geojson = await this.fetchShipmentGeoJson(shipmentId, deadline);
      }

      return this.normalizeResponse(shipment, geojson, request, baseResult);
    } catch (error: unknown) {
      return this.mapError(error, identifierType, baseResult);
    }
  }

  // ─── API Calls ──────────────────────────────────────────────────────────────

  private async requestJson<T>(
    path: string,
    init: { method: "GET" | "POST"; body?: Record<string, unknown> },
    deadline: number,
    allowStatusCodes: number[] = [],
  ): Promise<{ status: number; data: T }> {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new ShipsgoTimeoutError();
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);

    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
        "X-Shipsgo-User-Token": this.apiToken!,
      };
      if (init.body) {
        headers["Content-Type"] = "application/json";
      }

      const response = await fetch(`${this.baseUrl}${path}`, {
        method: init.method,
        headers,
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: controller.signal,
        cache: "no-store",
      });

      let parsed: unknown = null;
      try {
        parsed = await response.json();
      } catch {
        parsed = null;
      }

      if (!response.ok && !allowStatusCodes.includes(response.status)) {
        const apiMessage =
          parsed && typeof parsed === "object" && "message" in parsed
            ? String((parsed as { message?: unknown }).message || "")
            : undefined;
        throw new ShipsgoHttpError(response.status, apiMessage);
      }

      return { status: response.status, data: parsed as T };
    } catch (error: unknown) {
      if (
        error instanceof ShipsgoHttpError ||
        error instanceof ShipsgoTimeoutError
      ) {
        throw error;
      }
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new ShipsgoTimeoutError();
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new ShipsgoTimeoutError();
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  private async findExistingShipmentId(
    trackingNumber: string,
    identifierType: TrackingIdentifierType,
    deadline: number,
  ): Promise<number | null> {
    const target = normalizeId(trackingNumber);
    const primaryField =
      identifierType === "container" ? "container_number" : "booking_number";

    // Query by the primary identifier field first
    const primaryMatch = await this.queryShipmentListByFilter(
      primaryField,
      trackingNumber,
      target,
      deadline,
    );
    if (primaryMatch !== null) return primaryMatch;

    // Fallback: check if previously created with this identifier stored in `reference`
    const referenceMatch = await this.queryShipmentListByFilter(
      "reference",
      trackingNumber,
      target,
      deadline,
    );
    return referenceMatch;
  }

  private async queryShipmentListByFilter(
    field: "container_number" | "booking_number" | "reference",
    rawValue: string,
    normalizedTarget: string,
    deadline: number,
  ): Promise<number | null> {
    const query = new URLSearchParams();
    query.set(`filters[${field}]`, `eq:${rawValue}`);
    query.set("take", "25");

    const { status, data } = await this.requestJson<{
      shipments?: ShipsgoShipmentShort[];
    }>(`/ocean/shipments?${query.toString()}`, { method: "GET" }, deadline, [404]);

    if (status === 404 || !Array.isArray(data?.shipments)) {
      return null;
    }

    const matches = data.shipments.filter((s) => {
      if (typeof s?.id !== "number") return false;
      return (
        normalizeId(s.container_number) === normalizedTarget ||
        normalizeId(s.booking_number) === normalizedTarget ||
        normalizeId(s.reference) === normalizedTarget
      );
    });

    if (matches.length === 0) return null;

    // Prefer an actively tracked (non-discarded) shipment
    const active = matches.find((s) => !s.discarded_at);
    return (active || matches[0]).id;
  }

  private async createShipment(
    request: TrackingLookupRequest,
    identifierType: TrackingIdentifierType,
    deadline: number,
  ): Promise<{ id: number; createdNow: boolean }> {
    const body: Record<string, unknown> = {};

    if (identifierType === "container") {
      body.container_number = request.number;
    } else {
      // ShipsGo v2 uses booking_number for both booking references and master B/L numbers
      body.booking_number = request.number;
    }

    // Keep the identifier in reference (minLength 5, maxLength 128 per ShipsGo v2 spec)
    if (request.number.length >= 5 && request.number.length <= 128) {
      body.reference = request.number;
    }

    if (request.sealine) {
      const scac = request.sealine.trim().toUpperCase();
      if (SCAC_PATTERN.test(scac)) {
        body.carrier = scac;
      }
    }

    const { status, data } = await this.requestJson<{
      message?: string;
      shipment?: ShipsgoShipmentShort;
    }>("/ocean/shipments", { method: "POST", body }, deadline, [409]);

    const id = data?.shipment?.id;
    if (typeof id !== "number") {
      throw new ShipsgoHttpError(status, data?.message || "MISSING_SHIPMENT_ID");
    }

    return { id, createdNow: status !== 409 };
  }

  private async fetchShipmentDetails(
    shipmentId: number,
    deadline: number,
  ): Promise<ShipsgoShipment> {
    const { data } = await this.requestJson<{
      message?: string;
      shipment?: ShipsgoShipment;
    }>(`/ocean/shipments/${shipmentId}`, { method: "GET" }, deadline);

    if (!data?.shipment) {
      throw new ShipsgoHttpError(404, "SHIPMENT_NOT_FOUND");
    }

    return data.shipment;
  }

  private async fetchShipmentGeoJson(
    shipmentId: number,
    deadline: number,
  ): Promise<ShipsgoGeoJsonResponse["geojson"]> {
    try {
      const { status, data } = await this.requestJson<ShipsgoGeoJsonResponse>(
        `/ocean/shipments/${shipmentId}/geojson`,
        { method: "GET" },
        deadline,
        [404],
      );
      if (status === 404) return null;
      return data?.geojson ?? null;
    } catch (error: unknown) {
      // Auth, billing, rate-limit, and timeout errors should propagate;
      // non-fatal geometry errors degrade cleanly to text-only results.
      if (
        error instanceof ShipsgoTimeoutError ||
        (error instanceof ShipsgoHttpError &&
          (error.status === 401 ||
            error.status === 402 ||
            error.status === 403 ||
            error.status === 429))
      ) {
        throw error;
      }
      return null;
    }
  }

  private isPendingCarrierFetch(shipment: ShipsgoShipment): boolean {
    const status = (shipment.status || "").toUpperCase();
    const hasMovements = Array.isArray(shipment.containers)
      ? shipment.containers.some(
          (c) => Array.isArray(c.movements) && c.movements.length > 0,
        )
      : false;
    return (status === "NEW" || status === "INPROGRESS") && !hasMovements;
  }

  private sleepWithDeadline(ms: number, deadline: number): Promise<void> {
    const wait = Math.min(ms, Math.max(0, deadline - Date.now()));
    if (wait <= 0) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, wait));
  }

  // ─── Response Normalization ─────────────────────────────────────────────────

  private normalizeResponse(
    shipment: ShipsgoShipment,
    geojson: ShipsgoGeoJsonResponse["geojson"],
    request: TrackingLookupRequest,
    base: Omit<TrackingResult, "status" | "userMessage">,
  ): TrackingResult {
    const shipmentStatus = (shipment.status || "").toUpperCase();

    if (shipmentStatus === "UNTRACKED") {
      return {
        ...base,
        status: "not_found",
        userMessage:
          "لم يتم العثور على بيانات لهذا الرقم لدى الخطوط الملاحية. تأكد من صحة الرقم.",
      };
    }

    // 1. Parse GeoJSON points, route waypoints, and live vessel position
    const coordsByCode = new Map<string, { latitude: number; longitude: number }>();
    const geoWaypoints: TrackingPort[] = [];
    let currentLinePosition: { latitude: number; longitude: number } | undefined;
    let currentPointPosition: { latitude: number; longitude: number } | undefined;
    let lastPastPointPosition: { latitude: number; longitude: number } | undefined;
    let geoVessel: TrackingVessel | undefined;
    let geoVoyage: string | undefined;

    const features = Array.isArray(geojson?.features) ? geojson.features : [];
    for (const feature of features) {
      if (feature.geometry?.type === "Point") {
        const pt = feature as ShipsgoGeoJsonPointFeature;
        const coords = pt.geometry?.coordinates;
        if (!isFiniteCoordPair(coords)) continue;

        const [lng, lat] = coords;
        const pointCoords = { latitude: lat, longitude: lng };
        const loc = pt.properties?.location;
        const code = loc?.code?.trim().toUpperCase();

        if (code) {
          coordsByCode.set(code, pointCoords);
        }

        const waypoint = toTrackingPort(
          loc || { name: code || "" },
          coordsByCode,
          pointCoords,
        );
        if (waypoint) {
          geoWaypoints.push(waypoint);
        }

        const featStatus = (pt.properties?.status || "").toUpperCase();
        if (featStatus === "CURRENT") {
          currentPointPosition = pointCoords;
        } else if (featStatus === "PAST") {
          lastPastPointPosition = pointCoords;
        }
      } else if (feature.geometry?.type === "LineString") {
        const line = feature as ShipsgoGeoJsonLineStringFeature;
        const props = line.properties;
        const featStatus = (props?.status || "").toUpperCase();

        if (props?.current?.coordinates && isFiniteCoordPair(props.current.coordinates)) {
          const [lng, lat] = props.current.coordinates;
          currentLinePosition = { latitude: lat, longitude: lng };
        }

        if (
          props?.vessel?.name &&
          (!geoVessel || featStatus === "CURRENT")
        ) {
          geoVessel = {
            name: props.vessel.name.trim(),
            imo: typeof props.vessel.imo === "number" ? props.vessel.imo : undefined,
          };
          if (props.voyage?.trim()) {
            geoVoyage = props.voyage.trim();
          }
        }
      }
    }

    // 2. Select relevant containers & normalize milestone movements
    const containers = Array.isArray(shipment.containers) ? shipment.containers : [];
    const targetNorm = normalizeId(request.number);

    let selectedContainers = containers;
    let primaryContainer: ShipsgoContainer | undefined = containers[0];

    if (request.type === "container") {
      const exactContainer = containers.find(
        (c) => normalizeId(c.number) === targetNorm,
      );
      if (exactContainer) {
        selectedContainers = [exactContainer];
        primaryContainer = exactContainer;
      }
    }

    const events: TrackingEvent[] = [];
    const seenEventKeys = new Set<string>();

    for (const container of selectedContainers) {
      const movements = Array.isArray(container.movements) ? container.movements : [];
      for (const mv of movements) {
        const isoDate = toIsoTimestamp(mv.timestamp);
        if (!isoDate) continue;

        const code = (mv.event || "").trim().toUpperCase();
        const description = MOVEMENT_DESCRIPTIONS[code] || code || "حدث غير محدد";
        const isActual = (mv.status || "").toUpperCase() === "ACT";
        const port = toTrackingPort(mv.location, coordsByCode);
        const vesselName = mv.vessel?.name?.trim() || undefined;
        const voyage = mv.voyage?.trim() || undefined;
        const imo = typeof mv.vessel?.imo === "number" ? mv.vessel.imo : undefined;

        const dedupeKey = `${code}|${isActual ? "ACT" : "EST"}|${isoDate}|${port?.code || port?.name || ""}|${vesselName || ""}|${voyage || ""}`;
        if (seenEventKeys.has(dedupeKey)) continue;
        seenEventKeys.add(dedupeKey);

        events.push({
          date: isoDate,
          description,
          location: port?.name,
          port,
          vessel: vesselName,
          voyage,
          imo,
          isActual,
        });
      }
    }

    // Chronological order (oldest -> newest)
    events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // 3. If carrier data has not arrived yet (no events), show pending error rather than false success
    if (events.length === 0) {
      return {
        ...base,
        status: "provider_error",
        userMessage: "لم يستجب الخط الملاحي للاستعلام. يرجى المحاولة لاحقاً.",
      };
    }

    // 4. Build route waypoints (prefer GeoJSON points with real coordinates; fallback to route/event ports)
    const originPort =
      toTrackingPort(shipment.route?.port_of_loading?.location, coordsByCode) ||
      geoWaypoints[0] ||
      events[0]?.port;

    const destinationPort =
      toTrackingPort(shipment.route?.port_of_discharge?.location, coordsByCode) ||
      (geoWaypoints.length > 1 ? geoWaypoints[geoWaypoints.length - 1] : undefined) ||
      (events.length > 1 ? events[events.length - 1]?.port : undefined);

    let waypoints: TrackingPort[] = [];
    if (geoWaypoints.length > 0) {
      waypoints = geoWaypoints;
    } else {
      const seenPorts = new Set<string>();
      const pushPort = (p: TrackingPort | undefined) => {
        if (!p || !p.name) return;
        const key = (p.code || p.name).toUpperCase();
        if (seenPorts.has(key)) return;
        seenPorts.add(key);
        waypoints.push(p);
      };
      pushPort(originPort);
      for (const evt of events) pushPort(evt.port);
      pushPort(destinationPort);
    }

    const route: TrackingRoute | undefined =
      waypoints.length > 0 || originPort || destinationPort
        ? { originPort, destinationPort, waypoints }
        : undefined;

    // 5. Vessel & voyage (prefer latest actual movement with vessel, then any movement, then GeoJSON)
    let primaryVessel: TrackingVessel | undefined;
    let primaryVoyage: string | undefined;

    const actualWithVessel = [...events].reverse().find((e) => e.isActual && e.vessel);
    const anyWithVessel = actualWithVessel || events.find((e) => e.vessel);

    if (anyWithVessel?.vessel) {
      primaryVessel = {
        name: anyWithVessel.vessel,
        imo: anyWithVessel.imo,
      };
      primaryVoyage = anyWithVessel.voyage || events.find((e) => e.voyage)?.voyage;
    } else if (geoVessel) {
      primaryVessel = geoVessel;
      primaryVoyage = geoVoyage;
    }

    // 6. Departure, arrival, and ETA
    const actualDepartureEvt = events.find(
      (e) =>
        e.isActual &&
        (e.description === MOVEMENT_DESCRIPTIONS.DEPA ||
          e.description === MOVEMENT_DESCRIPTIONS.LOAD),
    );
    const routeLoadingDate = toIsoTimestamp(
      shipment.route?.port_of_loading?.date_of_loading,
    );
    const departureDate = actualDepartureEvt?.date || routeLoadingDate;
    const isDepartureActual =
      Boolean(actualDepartureEvt) ||
      (Boolean(routeLoadingDate) &&
        ["LOADED", "SAILING", "ARRIVED", "DISCHARGED"].includes(shipmentStatus));

    const actualArrivalEvents = events.filter(
      (e) =>
        e.isActual &&
        (e.description === MOVEMENT_DESCRIPTIONS.ARRV ||
          e.description === MOVEMENT_DESCRIPTIONS.DISC),
    );
    const destinationCode = destinationPort?.code?.toUpperCase();
    const destinationActualArrival = destinationCode
      ? [...actualArrivalEvents]
          .reverse()
          .find((e) => e.port?.code?.toUpperCase() === destinationCode)
      : undefined;
    const finalActualArrival =
      destinationActualArrival ||
      (shipmentStatus === "ARRIVED" || shipmentStatus === "DISCHARGED"
        ? actualArrivalEvents[actualArrivalEvents.length - 1]
        : undefined);

    const arrivalDate = finalActualArrival?.date;
    const isArrivalActual = Boolean(arrivalDate);

    const plannedArrivalEvent = [...events]
      .reverse()
      .find(
        (e) =>
          !e.isActual &&
          (e.description === MOVEMENT_DESCRIPTIONS.ARRV ||
            e.description === MOVEMENT_DESCRIPTIONS.DISC),
      );
    const routeEta =
      toIsoTimestamp(shipment.route?.port_of_discharge?.date_of_discharge_predicted) ||
      toIsoTimestamp(shipment.route?.port_of_discharge?.date_of_discharge);

    const eta = !isArrivalActual ? routeEta || plannedArrivalEvent?.date : undefined;

    // 7. Live / last known position from GeoJSON
    const updatedAt =
      toIsoTimestamp(shipment.checked_at) ||
      toIsoTimestamp(shipment.updated_at) ||
      new Date().toISOString();

    const fallbackWaypointWithCoords = [...waypoints]
      .reverse()
      .find((wp) => wp.latitude != null && wp.longitude != null);

    const positionCoords =
      currentLinePosition ||
      currentPointPosition ||
      lastPastPointPosition ||
      (fallbackWaypointWithCoords
        ? {
            latitude: fallbackWaypointWithCoords.latitude!,
            longitude: fallbackWaypointWithCoords.longitude!,
          }
        : undefined);

    const hasCoordinates =
      Boolean(positionCoords) ||
      waypoints.some((wp) => wp.latitude != null && wp.longitude != null);

    const lastPosition = positionCoords
      ? {
          latitude: positionCoords.latitude,
          longitude: positionCoords.longitude,
          updatedAt,
        }
      : undefined;

    // 8. Carrier & container metadata
    const carrier =
      shipment.carrier?.name || shipment.carrier?.scac
        ? {
            name: shipment.carrier.name?.trim() || undefined,
            code: shipment.carrier.scac?.trim() || undefined,
          }
        : undefined;

    const rawContainerNum =
      (primaryContainer?.number &&
      primaryContainer.number.toUpperCase() !== "NOT_ASSIGNED"
        ? primaryContainer.number.trim()
        : undefined) ||
      shipment.container_number?.trim() ||
      undefined;

    const containerType = primaryContainer
      ? formatContainerType(primaryContainer)
      : undefined;

    return {
      ...base,
      status: hasCoordinates ? "success" : "success_text_only",
      carrier,
      vessel: primaryVessel,
      voyage: primaryVoyage,
      containerNumber: rawContainerNum,
      containerType,
      route,
      events,
      departureDate,
      arrivalDate,
      eta,
      isDepartureActual,
      isArrivalActual,
      lastPosition,
      lastUpdatedAt: updatedAt,
      userMessage: undefined,
    };
  }

  // ─── Error Mapping ──────────────────────────────────────────────────────────

  private mapError(
    error: unknown,
    identifierType: TrackingIdentifierType,
    base: Omit<TrackingResult, "status" | "userMessage">,
  ): TrackingResult {
    if (error instanceof ShipsgoTimeoutError) {
      return {
        ...base,
        status: "timeout",
        userMessage: "انتهت مهلة الاتصال بمزود التتبع. يرجى المحاولة لاحقاً.",
      };
    }

    if (error instanceof ShipsgoHttpError) {
      switch (error.status) {
        case 401:
        case 403:
          return {
            ...base,
            status: "auth_error",
            userMessage: "خدمة التتبع البحري غير متاحة حالياً بسبب خطأ في المصادقة.",
          };
        case 402:
          return {
            ...base,
            status: "provider_error",
            userMessage: SHIPSGO_CREDITS_EXHAUSTED_MESSAGE,
          };
        case 404:
          return {
            ...base,
            status: "not_found",
            userMessage:
              "لم يتم العثور على بيانات لهذا الرقم لدى الخطوط الملاحية. تأكد من صحة الرقم.",
          };
        case 400:
        case 422:
          return {
            ...base,
            status: "invalid_number",
            userMessage:
              identifierType === "container"
                ? "رقم الحاوية غير صالح. يرجى التحقق من الرقم وإعادة المحاولة."
                : "رقم التتبع غير صالح.",
          };
        case 429:
          return {
            ...base,
            status: "rate_limited",
            userMessage: "تم تجاوز الحد المسموح من الطلبات. يرجى المحاولة بعد قليل.",
          };
        default:
          return {
            ...base,
            status: "provider_error",
            userMessage: "تعذر الاتصال بمزود التتبع البحري. يرجى المحاولة لاحقاً.",
          };
      }
    }

    return {
      ...base,
      status: "provider_error",
      userMessage: "حدث خطأ أثناء الاتصال بمزود التتبع. يرجى المحاولة لاحقاً.",
    };
  }
}
