/**
 * @buddygeo/sdk — Zero-dependency TypeScript/JavaScript client for BuddyGeo.
 */

export type TravelProfile = 'drive' | 'cycle' | 'walk';
export type ReverseDetail = 'full' | 'street' | 'locality';

export interface LatLon {
  lat: number;
  lon: number;
}

export interface BuddyGeoClientOptions {
  /** Workspace API key (`bg_live_...`) from https://www.buddygeo.com/dashboard/keys */
  apiKey: string;
  /** Optional custom API gateway base URL (defaults to https://www.buddygeo.com) */
  baseUrl?: string;
  /** Request timeout in milliseconds (defaults to 45000) */
  timeoutMs?: number;
  /** Custom fetch implementation (defaults to globalThis.fetch) */
  fetch?: typeof fetch;
}

export interface BuddyGeoResponseMeta {
  requestId: string | null;
  creditsCharged: number | null;
  creditsRemaining: number | null;
  aiActionsCharged: number | null;
  aiActionsRemaining: number | null;
  aiStage: string | null;
}

export class BuddyGeoApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  readonly nextStep: string | null;
  readonly retryAfterSeconds: number | null;
  readonly payload: unknown;

  constructor(params: {
    message: string;
    status: number;
    code: string;
    requestId?: string | null;
    nextStep?: string | null;
    retryAfterSeconds?: number | null;
    payload?: unknown;
  }) {
    super(params.message);
    this.name = 'BuddyGeoApiError';
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId ?? null;
    this.nextStep = params.nextStep ?? null;
    this.retryAfterSeconds = params.retryAfterSeconds ?? null;
    this.payload = params.payload;
  }
}

export interface SearchParams {
  q: string;
  limit?: number;
  country?: string;
  language?: string;
  aiRepair?: boolean;
}

export interface ReverseParams {
  lat: number;
  lon: number;
  language?: string;
  detail?: ReverseDetail;
}

export interface CleanGeocodeParams {
  q: string;
  country?: string;
  language?: string;
  returnNotes?: boolean;
}

export interface SpatialQaPoint {
  id?: string;
  label?: string;
  lat?: number;
  lon?: number;
  address?: string;
}

export interface AskParams {
  question: string;
  points?: SpatialQaPoint[];
  batchJobId?: string;
  country?: string;
  language?: string;
}

export interface RouteParams {
  origin: LatLon;
  destination: LatLon;
  profile?: TravelProfile;
}

export interface IsochroneParams {
  origin: LatLon;
  minutes?: number[];
  profile?: TravelProfile;
}

export interface MatrixParams {
  sources: LatLon[];
  targets: LatLon[];
  profile?: TravelProfile;
}

export interface NearbyPlacesParams {
  lat: number;
  lon: number;
  radiusM?: number;
  category?: string;
  limit?: number;
}

export interface BatchRowInput {
  id: string;
  address?: string;
  q?: string;
  lat?: number;
  lon?: number;
}

export interface SubmitBatchParams {
  rows: BatchRowInput[];
  name?: string;
  direction?: 'address' | 'coordinates';
  aiRepairEnabled?: boolean;
  maxAiActions?: number;
  idempotencyKey?: string;
}

function parseOptionalInt(val: string | null): number | null {
  if (!val) return null;
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) ? n : null;
}

function extractMeta(headers: Headers): BuddyGeoResponseMeta {
  return {
    requestId: headers.get('x-request-id'),
    creditsCharged: parseOptionalInt(headers.get('x-credits-charged')),
    creditsRemaining: parseOptionalInt(headers.get('x-credits-remaining')),
    aiActionsCharged: parseOptionalInt(headers.get('x-ai-actions-charged')),
    aiActionsRemaining: parseOptionalInt(headers.get('x-ai-actions-remaining')),
    aiStage: headers.get('x-ai-stage'),
  };
}

function generateIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `sdk-${globalThis.crypto.randomUUID()}`;
  }
  return `sdk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export class BuddyGeoClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  /** Metadata headers captured from the most recent HTTP response */
  lastMeta: BuddyGeoResponseMeta | null = null;

  constructor(options: BuddyGeoClientOptions) {
    const key = (options?.apiKey ?? '').trim();
    if (!key) {
      throw new Error(
        'BuddyGeoClient requires an `apiKey`. Create a free key at https://www.buddygeo.com/dashboard/keys',
      );
    }
    this.apiKey = key;
    this.baseUrl = (options.baseUrl ?? 'https://www.buddygeo.com').replace(
      /\/+$/,
      '',
    );
    this.timeoutMs = options.timeoutMs ?? 45_000;
    this.fetchImpl = options.fetch ?? globalThis.fetch;
  }

  private async request<T>(
    path: string,
    init?: {
      method?: 'GET' | 'POST' | 'DELETE';
      body?: Record<string, unknown>;
      headers?: Record<string, string>;
    },
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const res = await this.fetchImpl(url, {
      method: init?.method ?? 'GET',
      headers: {
        'X-API-Key': this.apiKey,
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    this.lastMeta = extractMeta(res.headers);

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { raw: text };
      }
    }

    if (!res.ok) {
      const obj =
        parsed && typeof parsed === 'object'
          ? (parsed as Record<string, unknown>)
          : {};
      const errObj =
        obj.error && typeof obj.error === 'object'
          ? (obj.error as Record<string, unknown>)
          : obj;
      const code =
        typeof errObj.code === 'string' ? errObj.code : `http_${res.status}`;
      const message =
        typeof errObj.message === 'string'
          ? errObj.message
          : `BuddyGeo API request failed with HTTP ${res.status}`;
      const nextStep =
        typeof errObj.next_step === 'string' ? errObj.next_step : null;
      const retryAfter =
        typeof errObj.retry_after_s === 'number'
          ? errObj.retry_after_s
          : parseOptionalInt(res.headers.get('retry-after'));

      throw new BuddyGeoApiError({
        message,
        status: res.status,
        code,
        requestId:
          typeof obj.request_id === 'string'
            ? obj.request_id
            : this.lastMeta.requestId,
        nextStep,
        retryAfterSeconds: retryAfter,
        payload: parsed,
      });
    }

    return parsed as T;
  }

  /** Forward geocode an address or place name into verified WGS84 coordinates */
  search<T = Record<string, unknown>>(params: SearchParams): Promise<T> {
    const qs = new URLSearchParams({ q: params.q });
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    if (params.country) qs.set('country', params.country);
    if (params.language) qs.set('language', params.language);
    if (params.aiRepair) qs.set('ai_repair', 'true');
    return this.request<T>(`/v1/search?${qs.toString()}`);
  }

  /** Reverse geocode latitude/longitude coordinates into a structured street address */
  reverse<T = Record<string, unknown>>(params: ReverseParams): Promise<T> {
    const qs = new URLSearchParams({
      lat: String(params.lat),
      lon: String(params.lon),
    });
    if (params.language) qs.set('language', params.language);
    if (params.detail) qs.set('detail', params.detail);
    return this.request<T>(`/v1/reverse?${qs.toString()}`);
  }

  /** Cascade AI messy-address repair + deterministic OSM verification + delivery note extraction */
  cleanGeocode<T = Record<string, unknown>>(
    params: CleanGeocodeParams,
  ): Promise<T> {
    return this.request<T>('/v1/ai/clean-geocode', {
      method: 'POST',
      body: {
        q: params.q,
        ...(params.country ? { country: params.country } : {}),
        ...(params.language ? { language: params.language } : {}),
        ...(params.returnNotes !== undefined
          ? { return_notes: params.returnNotes }
          : {}),
      },
    });
  }

  /** Plain-English Spatial Q&A backed by deterministic Nominatim, Valhalla, and PostGIS calls */
  ask<T = Record<string, unknown>>(params: AskParams): Promise<T> {
    return this.request<T>('/v1/ai/ask', {
      method: 'POST',
      body: {
        question: params.question,
        ...(params.points ? { points: params.points } : {}),
        ...(params.batchJobId ? { batch_job_id: params.batchJobId } : {}),
        ...(params.country ? { country: params.country } : {}),
        ...(params.language ? { language: params.language } : {}),
      },
    });
  }

  /** Compute a road, bike, or walk route via Valhalla */
  route<T = Record<string, unknown>>(params: RouteParams): Promise<T> {
    return this.request<T>('/v1/route', {
      method: 'POST',
      body: {
        origin: params.origin,
        destination: params.destination,
        profile: params.profile ?? 'drive',
      },
    });
  }

  /** Compute real drive, cycle, or walk travel-time polygons (GeoJSON isochrones) via Valhalla */
  isochrone<T = Record<string, unknown>>(params: IsochroneParams): Promise<T> {
    return this.request<T>('/v1/isochrone', {
      method: 'POST',
      body: {
        origin: params.origin,
        minutes: params.minutes ?? [5, 10, 15],
        profile: params.profile ?? 'drive',
      },
    });
  }

  /** Compute a travel-time and road-distance matrix (up to 25x25) via Valhalla */
  matrix<T = Record<string, unknown>>(params: MatrixParams): Promise<T> {
    return this.request<T>('/v1/matrix', {
      method: 'POST',
      body: {
        sources: params.sources,
        targets: params.targets,
        profile: params.profile ?? 'drive',
      },
    });
  }

  /** Search nearby OpenStreetMap places and POIs within a meter radius via PostGIS */
  nearbyPlaces<T = Record<string, unknown>>(
    params: NearbyPlacesParams,
  ): Promise<T> {
    const qs = new URLSearchParams({
      lat: String(params.lat),
      lon: String(params.lon),
    });
    if (params.radiusM !== undefined) qs.set('radius_m', String(params.radiusM));
    if (params.category) qs.set('category', params.category);
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    return this.request<T>(`/v1/places/nearby?${qs.toString()}`);
  }

  /** Submit an asynchronous batch geocoding job with optional Cascade AI messy-address repair */
  submitBatch<T = Record<string, unknown>>(
    params: SubmitBatchParams,
  ): Promise<T> {
    const normalizedRows = params.rows.map((r) => ({
      id: r.id,
      ...(r.address !== undefined
        ? { address: r.address }
        : r.q !== undefined
          ? { address: r.q }
          : {}),
      ...(r.lat !== undefined ? { lat: r.lat } : {}),
      ...(r.lon !== undefined ? { lon: r.lon } : {}),
    }));
    const direction =
      params.direction ??
      (normalizedRows.some((r) => typeof r.address === 'string')
        ? 'address'
        : 'coordinates');

    return this.request<T>('/v1/batch', {
      method: 'POST',
      headers: {
        'Idempotency-Key': params.idempotencyKey ?? generateIdempotencyKey(),
      },
      body: {
        direction,
        ...(params.name ? { name: params.name } : {}),
        ...(params.aiRepairEnabled !== undefined
          ? { ai_repair_enabled: params.aiRepairEnabled }
          : {}),
        ...(params.maxAiActions !== undefined
          ? { max_ai_actions: params.maxAiActions }
          : {}),
        rows: normalizedRows,
      },
    });
  }

  /** Poll status, progress, and credit usage of an async batch job */
  getBatchStatus<T = Record<string, unknown>>(jobId: string): Promise<T> {
    return this.request<T>(`/v1/batch/${encodeURIComponent(jobId)}`);
  }

  /** Fetch completed batch job results */
  getBatchResults<T = Record<string, unknown>>(jobId: string): Promise<T> {
    return this.request<T>(`/v1/batches/${encodeURIComponent(jobId)}/results`);
  }

  /** Check active workspace plan, monthly spatial credits, AI actions, packs, and rate limits */
  getUsage<T = Record<string, unknown>>(): Promise<T> {
    return this.request<T>('/v1/usage');
  }
}

export default BuddyGeoClient;
