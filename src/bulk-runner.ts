import type { ChargeOptions, ChargeResult } from 'apify';

export const DEFAULT_VANEFORM_BULK_API_URL = 'https://vaneform.com/api/v1/traffic/bulk';
export const MAX_INPUT_DOMAINS = 50_000;
export const BATCH_SIZE = 100;
export const DEFAULT_CONCURRENCY = 2;
export const MAX_CONCURRENCY_LIMIT = 4;
export const MAX_TAIL_RETRY_ROUNDS = 2;
export const DEFAULT_MAX_HTTP_ATTEMPTS = 6;
export const DEFAULT_HTTP_TIMEOUT_MS = 65_000;
export const PPE_EVENT_NAME = 'domain-checked';

export const RETRYABLE_ERROR_REASONS = new Set([
  'deadline_exceeded',
  'upstream_timeout',
  'upstream_unavailable',
  'upstream_domain_mismatch',
]);

export interface ActorInput {
  domains: string[];
  maxConcurrency?: number;
  retryFailedTail?: boolean;
  vaneformApiKey?: string;
}

export interface NormalizedDomainEntry {
  requestedDomain: string;
  normalizedDomain: string;
}

export interface ValidatedConfig {
  apiKey: string;
  entries: NormalizedDomainEntry[];
  maxConcurrency: number;
  retryFailedTail: boolean;
}

export interface ApiTopCountry {
  country_code: number;
  country: string;
  share_pct: number;
}

export interface ApiDomainResult {
  requested_domain: string;
  normalized_domain: string | null;
  source_domain: string | null;
  status: 'ok' | 'stale_only' | 'no_data' | 'error';
  status_reason: string | null;
  as_of_month: string | null;
  global_visits: number | null;
  is_small: boolean | null;
  category: string | null;
  ru_share_pct: number | null;
  top_countries: ApiTopCountry[];
  recent_months: Record<string, number>;
  deduplicated: boolean;
  dedup_reason: string | null;
  credits_charged: number;
  error_reason: string | null;
}

export interface ApiBulkResponse {
  request_id: string;
  billing_month: string;
  idempotency_key: string | null;
  deadline_reached: boolean;
  summary: {
    total: number;
    ok: number;
    stale_only: number;
    no_data: number;
    below_threshold: number;
    error: number;
    deduplicated: number;
    billed: number;
  };
  quota: {
    remaining: number;
    expires_at: string | null;
  };
  results: ApiDomainResult[];
}

export interface DatasetRow {
  requested_domain: string;
  normalized_domain: string | null;
  status: 'ok' | 'stale_only' | 'no_data' | 'error';
  status_reason: string | null;
  as_of_month: string | null;
  global_visits: number | null;
  is_small: boolean | null;
  category: string | null;
  top_country_1: string | null;
  top_country_1_share_pct: number | null;
  top_countries: ApiTopCountry[];
  recent_months: Record<string, number>;
  credits_charged: number;
  error_reason: string | null;
}

export interface RunnerLogger {
  info(message: string): void;
  warning(message: string): void;
  error(message: string): void;
}

export interface RunBulkTrafficOptions {
  input: Partial<ActorInput> | null | undefined;
  envApiKey?: string;
  runId: string;
  endpointUrl?: string;
  pushData: (items: DatasetRow[]) => Promise<void>;
  charge: (options: ChargeOptions) => Promise<ChargeResult>;
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  logger?: RunnerLogger;
  maxHttpAttempts?: number;
  httpTimeoutMs?: number;
  baseBackoffMs?: number;
  jitterMaxMs?: number;
  tailRetryDelayMs?: number;
}

export interface RunBulkTrafficSummary {
  inputCount: number;
  uniqueNormalizedCount: number;
  chunksTotal: number;
  chunksCompleted: number;
  rowsPushed: number;
  vaneformCreditsCharged: number;
  apifyEventsCharged: number;
  chargeLimitReached: boolean;
  statusCounts: Record<'ok' | 'stale_only' | 'no_data' | 'error', number>;
}

const defaultLogger: RunnerLogger = {
  info: (msg) => console.log(msg),
  warning: (msg) => console.warn(msg),
  error: (msg) => console.error(msg),
};

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Normalize a domain or URL string by trimming, lowercasing, stripping protocol,
 * userinfo, paths/query/hash, port, trailing dots, and leading `www.`.
 */
export function normalizeDomainEntry(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';

  let host = trimmed.replace(/^https?:\/\//, '').replace(/^\/\//, '');
  host = host.split(/[/?#]/, 1)[0] ?? '';

  const atIdx = host.lastIndexOf('@');
  if (atIdx !== -1) {
    host = host.slice(atIdx + 1);
  }

  host = host.replace(/:\d+$/, '').replace(/\.+$/, '').replace(/^www\./, '');
  return host;
}

/**
 * Normalize raw domain/URL inputs and deduplicate while preserving first-seen order.
 */
export function normalizeAndDeduplicateDomains(rawDomains: readonly string[]): NormalizedDomainEntry[] {
  const seen = new Set<string>();
  const entries: NormalizedDomainEntry[] = [];

  for (const raw of rawDomains) {
    const trimmed = raw.trim();
    const normalized = normalizeDomainEntry(trimmed);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    entries.push({
      requestedDomain: trimmed,
      normalizedDomain: normalized,
    });
  }

  return entries;
}

/**
 * Split a list into fixed-size chunks of at most `size` items.
 */
export function chunkArray<T>(items: readonly T[], size = BATCH_SIZE): T[][] {
  if (!Number.isInteger(size) || size <= 0) {
    throw new Error('Chunk size must be a positive integer.');
  }
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Validate Actor input and API key at startup; throws immediately on invalid or missing values.
 */
export function validateConfig(
  input: Partial<ActorInput> | null | undefined,
  envApiKey?: string,
): ValidatedConfig {
  if (!input || typeof input !== 'object') {
    throw new Error('Actor input is required.');
  }

  const inputKey = typeof input.vaneformApiKey === 'string' ? input.vaneformApiKey.trim() : '';
  const envKey = typeof envApiKey === 'string' ? envApiKey.trim() : '';
  const apiKey = inputKey || envKey;

  if (!apiKey) {
    throw new Error(
      'Missing Vaneform API key. Provide "vaneformApiKey" in Actor input or configure the VANEFORM_BULK_API_KEY environment secret.',
    );
  }

  if (!Array.isArray(input.domains) || input.domains.length === 0) {
    throw new Error('Input "domains" must be a non-empty array of domain strings.');
  }

  if (input.domains.length > MAX_INPUT_DOMAINS) {
    throw new Error(
      `Input "domains" exceeds the maximum of ${MAX_INPUT_DOMAINS} entries (received ${input.domains.length}).`,
    );
  }

  for (let i = 0; i < input.domains.length; i++) {
    if (typeof input.domains[i] !== 'string') {
      throw new Error(`Input "domains[${i}]" must be a string.`);
    }
  }

  const maxConcurrency =
    input.maxConcurrency === undefined ? DEFAULT_CONCURRENCY : input.maxConcurrency;
  if (
    typeof maxConcurrency !== 'number' ||
    !Number.isInteger(maxConcurrency) ||
    maxConcurrency < 1 ||
    maxConcurrency > MAX_CONCURRENCY_LIMIT
  ) {
    throw new Error(
      `Input "maxConcurrency" must be an integer between 1 and ${MAX_CONCURRENCY_LIMIT}.`,
    );
  }

  const retryFailedTail =
    input.retryFailedTail === undefined ? true : input.retryFailedTail;
  if (typeof retryFailedTail !== 'boolean') {
    throw new Error('Input "retryFailedTail" must be a boolean.');
  }

  const entries = normalizeAndDeduplicateDomains(input.domains);
  if (entries.length === 0) {
    throw new Error('Input "domains" produced zero valid domains after normalization.');
  }

  return {
    apiKey,
    entries,
    maxConcurrency,
    retryFailedTail,
  };
}

/**
 * Build a deterministic, printable-ASCII Idempotency-Key (<= 128 chars) for a chunk and round.
 */
export function buildIdempotencyKey(runId: string, chunkIndex: number, round: number): string {
  const sanitizedRunId = runId.replace(/[^\x21-\x7E]/g, '').slice(0, 80) || 'local';
  return `apify-${sanitizedRunId}-chunk-${chunkIndex}-r${round}`.slice(0, 128);
}

/**
 * Parse HTTP `Retry-After` header (seconds or HTTP-date) into milliseconds.
 */
export function parseRetryAfterMs(headerValue: string | null): number {
  if (!headerValue) return 0;
  const trimmed = headerValue.trim();
  if (!trimmed) return 0;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds * 1000);
  }

  const targetMs = Date.parse(trimmed);
  if (Number.isFinite(targetMs)) {
    return Math.max(0, targetMs - Date.now());
  }

  return 0;
}

/**
 * Flatten a Vaneform Bulk Traffic API item into a spreadsheet-ready Dataset row.
 */
export function toDatasetRow(entry: NormalizedDomainEntry, item: ApiDomainResult): DatasetRow {
  const topCountries = Array.isArray(item.top_countries) ? item.top_countries : [];
  const top1 = topCountries[0] ?? null;

  return {
    requested_domain: entry.requestedDomain,
    normalized_domain: item.normalized_domain ?? null,
    status: item.status,
    status_reason: item.status_reason ?? null,
    as_of_month: item.as_of_month ?? null,
    global_visits: item.global_visits ?? null,
    is_small: item.is_small ?? null,
    category: item.category ?? null,
    top_country_1: top1 ? top1.country : null,
    top_country_1_share_pct: top1 ? top1.share_pct : null,
    top_countries: topCountries,
    recent_months:
      item.recent_months && typeof item.recent_months === 'object' ? item.recent_months : {},
    credits_charged: typeof item.credits_charged === 'number' ? item.credits_charged : 0,
    error_reason: item.error_reason ?? null,
  };
}

interface ParsedErrorEnvelope {
  code?: string;
  message?: string;
  request_id?: string;
}

async function parseErrorEnvelope(res: Response): Promise<ParsedErrorEnvelope> {
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) return {};
  try {
    const json = (await res.json()) as { error?: ParsedErrorEnvelope };
    return json?.error ?? {};
  } catch {
    return {};
  }
}

async function postBatchWithRetries(params: {
  endpointUrl: string;
  apiKey: string;
  domains: string[];
  idempotencyKey: string;
  fetchFn: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  logger: RunnerLogger;
  maxHttpAttempts: number;
  httpTimeoutMs: number;
  baseBackoffMs: number;
  jitterMaxMs: number;
}): Promise<ApiBulkResponse> {
  const {
    endpointUrl,
    apiKey,
    domains,
    idempotencyKey,
    fetchFn,
    sleep,
    logger,
    maxHttpAttempts,
    httpTimeoutMs,
    baseBackoffMs,
    jitterMaxMs,
  } = params;

  const body = JSON.stringify({ domains });

  for (let attempt = 1; attempt <= maxHttpAttempts; attempt++) {
    let res: Response;
    try {
      res = await fetchFn(endpointUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body,
        signal: AbortSignal.timeout(httpTimeoutMs),
      });
    } catch (err) {
      if (attempt === maxHttpAttempts) {
        throw new Error(
          `Network error calling Vaneform Bulk Traffic API after ${attempt} attempts: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
      const jitter = jitterMaxMs > 0 ? Math.floor(Math.random() * jitterMaxMs) : 0;
      const delayMs = Math.min(30_000, baseBackoffMs * 2 ** (attempt - 1)) + jitter;
      logger.warning(
        `Network error on idempotency key ${idempotencyKey} (attempt ${attempt}/${maxHttpAttempts}); retrying in ${delayMs}ms.`,
      );
      await sleep(delayMs);
      continue;
    }

    if (res.status === 200) {
      const data = (await res.json()) as ApiBulkResponse;
      if (!Array.isArray(data?.results) || data.results.length !== domains.length) {
        throw new Error(
          `Invalid response from Vaneform Bulk Traffic API: expected ${domains.length} results, received ${
            Array.isArray(data?.results) ? data.results.length : 'non-array'
          }.`,
        );
      }
      return data;
    }

    const errInfo = await parseErrorEnvelope(res);
    const code = errInfo.code ?? 'unknown_error';
    const message = errInfo.message ?? `HTTP ${res.status}`;

    if (res.status === 429 && code === 'bulk_traffic_quota_exhausted') {
      throw new Error(
        `Vaneform Bulk Traffic credits exhausted (429 ${code}): ${message}. Top up credits at https://vaneform.com/bulk-api.`,
      );
    }

    const isRetryableHttp =
      (res.status === 409 && code === 'idempotency_in_progress') ||
      res.status === 429 ||
      res.status >= 500;

    if (isRetryableHttp && attempt < maxHttpAttempts) {
      const retryAfterHeader = res.headers.get('retry-after');
      const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
      const backoffMs = Math.min(30_000, baseBackoffMs * 2 ** (attempt - 1));
      const fallbackDelayMs =
        res.status === 409 && retryAfterMs === 0 ? Math.max(backoffMs, 5_000) : backoffMs;
      const jitter = jitterMaxMs > 0 ? Math.floor(Math.random() * jitterMaxMs) : 0;
      const delayMs = (retryAfterMs > 0 ? Math.max(retryAfterMs, backoffMs) : fallbackDelayMs) + jitter;

      logger.warning(
        `Received HTTP ${res.status} (${code}) for ${idempotencyKey} (attempt ${attempt}/${maxHttpAttempts}); waiting ${delayMs}ms before retrying with the same Idempotency-Key.`,
      );
      await sleep(delayMs);
      continue;
    }

    throw new Error(
      `Vaneform Bulk Traffic API error ${res.status} (${code})${
        errInfo.request_id ? ` [request_id=${errInfo.request_id}]` : ''
      }: ${message}`,
    );
  }

  throw new Error(`Exhausted ${maxHttpAttempts} HTTP attempts for ${idempotencyKey}.`);
}

async function processChunkWithTailRetries(params: {
  chunk: NormalizedDomainEntry[];
  chunkIndex: number;
  runId: string;
  apiKey: string;
  endpointUrl: string;
  retryFailedTail: boolean;
  fetchFn: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  logger: RunnerLogger;
  maxHttpAttempts: number;
  httpTimeoutMs: number;
  baseBackoffMs: number;
  jitterMaxMs: number;
  tailRetryDelayMs: number;
}): Promise<DatasetRow[]> {
  const { chunk, chunkIndex, retryFailedTail, tailRetryDelayMs, sleep, logger } = params;
  const resolvedItems: Array<ApiDomainResult | undefined> = new Array(chunk.length);
  let pendingIndices = chunk.map((_, i) => i);
  const maxRound = retryFailedTail ? MAX_TAIL_RETRY_ROUNDS : 0;

  for (let round = 0; round <= maxRound; round++) {
    const batchDomains = pendingIndices.map((idx) => chunk[idx].normalizedDomain);
    const idempotencyKey = buildIdempotencyKey(params.runId, chunkIndex, round);

    const response = await postBatchWithRetries({
      endpointUrl: params.endpointUrl,
      apiKey: params.apiKey,
      domains: batchDomains,
      idempotencyKey,
      fetchFn: params.fetchFn,
      sleep,
      logger,
      maxHttpAttempts: params.maxHttpAttempts,
      httpTimeoutMs: params.httpTimeoutMs,
      baseBackoffMs: params.baseBackoffMs,
      jitterMaxMs: params.jitterMaxMs,
    });

    const nextPending: number[] = [];
    for (let pos = 0; pos < pendingIndices.length; pos++) {
      const originalIdx = pendingIndices[pos];
      const item = response.results[pos];
      resolvedItems[originalIdx] = item;

      const isRetryableTailItem =
        item.status === 'error' &&
        ((item.error_reason !== null && RETRYABLE_ERROR_REASONS.has(item.error_reason)) ||
          (response.deadline_reached && item.error_reason !== 'invalid_domain'));

      if (isRetryableTailItem) {
        nextPending.push(originalIdx);
      }
    }

    if (nextPending.length === 0 || round === maxRound) {
      if (nextPending.length > 0) {
        logger.warning(
          `Chunk ${chunkIndex + 1}: ${nextPending.length} item(s) still unfinished after ${round} retry round(s).`,
        );
      }
      break;
    }

    logger.info(
      `Chunk ${chunkIndex + 1}: retrying ${nextPending.length} unfinished tail item(s) in round ${round + 1}/${maxRound}.`,
    );
    pendingIndices = nextPending;
    if (tailRetryDelayMs > 0) {
      await sleep(tailRetryDelayMs * (round + 1));
    }
  }

  return chunk.map((entry, idx) => {
    const item = resolvedItems[idx];
    if (!item) {
      throw new Error(`Missing resolved result for chunk ${chunkIndex} index ${idx}.`);
    }
    return toDatasetRow(entry, item);
  });
}

/**
 * Execute the full Vaneform Bulk Traffic Actor workflow:
 * validate input, normalize/deduplicate, chunk into <= 100 batches,
 * fetch concurrently with idempotent retries and tail retries,
 * push flattened rows to Dataset, and charge Apify PPE only for billed non-error domains.
 */
export async function runBulkTrafficActor(
  options: RunBulkTrafficOptions,
): Promise<RunBulkTrafficSummary> {
  const logger = options.logger ?? defaultLogger;
  const fetchFn = options.fetchFn ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const endpointUrl = options.endpointUrl ?? DEFAULT_VANEFORM_BULK_API_URL;
  const maxHttpAttempts = options.maxHttpAttempts ?? DEFAULT_MAX_HTTP_ATTEMPTS;
  const httpTimeoutMs = options.httpTimeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
  const baseBackoffMs = options.baseBackoffMs ?? 1_000;
  const jitterMaxMs = options.jitterMaxMs ?? 500;
  const tailRetryDelayMs = options.tailRetryDelayMs ?? 1_500;

  const validated = validateConfig(options.input, options.envApiKey);
  const inputCount = options.input?.domains?.length ?? 0;
  const chunks = chunkArray(validated.entries, BATCH_SIZE);

  logger.info(
    `Starting Bulk Website Traffic & Domain Analytics: ${inputCount} input entries -> ${validated.entries.length} unique domains across ${chunks.length} batch(es) (concurrency=${validated.maxConcurrency}, retryFailedTail=${validated.retryFailedTail}).`,
  );

  let nextChunkCursor = 0;
  let chargeLimitReached = false;
  let chunksCompleted = 0;
  let rowsPushed = 0;
  let vaneformCreditsCharged = 0;
  let apifyEventsCharged = 0;
  const statusCounts: Record<'ok' | 'stale_only' | 'no_data' | 'error', number> = {
    ok: 0,
    stale_only: 0,
    no_data: 0,
    error: 0,
  };

  let commitChain = Promise.resolve();

  const enqueueCommit = (chunkIndex: number, rows: DatasetRow[]): Promise<void> => {
    const runCommit = async (): Promise<void> => {
      await options.pushData(rows);
      chunksCompleted += 1;
      rowsPushed += rows.length;

      let billableCount = 0;
      for (const row of rows) {
        statusCounts[row.status] += 1;
        vaneformCreditsCharged += row.credits_charged;
        if (row.status !== 'error' && row.credits_charged > 0) {
          billableCount += 1;
        }
      }

      if (billableCount > 0 && !chargeLimitReached) {
        const chargeResult = await options.charge({
          eventName: PPE_EVENT_NAME,
          count: billableCount,
          idempotencyKey: `apify-${options.runId}-charge-chunk-${chunkIndex}`.slice(0, 128),
        });
        apifyEventsCharged += chargeResult.chargedCount;

        if (chargeResult.eventChargeLimitReached) {
          chargeLimitReached = true;
          logger.warning(
            `Apify Pay-Per-Event limit reached for "${PPE_EVENT_NAME}" after batch ${
              chunkIndex + 1
            }/${chunks.length} (charged ${chargeResult.chargedCount}/${billableCount}). Stopping cleanly.`,
          );
        }
      }

      logger.info(
        `Completed batch ${chunkIndex + 1}/${chunks.length}: ${rows.length} rows pushed, ${billableCount} billable domain(s).`,
      );
    };

    const next = commitChain.then(runCommit);
    commitChain = next.catch(() => undefined);
    return next;
  };

  const workerCount = Math.min(validated.maxConcurrency, chunks.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      if (chargeLimitReached) return;
      const chunkIndex = nextChunkCursor++;
      if (chunkIndex >= chunks.length) return;

      const rows = await processChunkWithTailRetries({
        chunk: chunks[chunkIndex],
        chunkIndex,
        runId: options.runId,
        apiKey: validated.apiKey,
        endpointUrl,
        retryFailedTail: validated.retryFailedTail,
        fetchFn,
        sleep,
        logger,
        maxHttpAttempts,
        httpTimeoutMs,
        baseBackoffMs,
        jitterMaxMs,
        tailRetryDelayMs,
      });

      await enqueueCommit(chunkIndex, rows);
    }
  });

  await Promise.all(workers);

  const summary: RunBulkTrafficSummary = {
    inputCount,
    uniqueNormalizedCount: validated.entries.length,
    chunksTotal: chunks.length,
    chunksCompleted,
    rowsPushed,
    vaneformCreditsCharged,
    apifyEventsCharged,
    chargeLimitReached,
    statusCounts,
  };

  logger.info(
    `Finished run: ${rowsPushed} domains pushed (ok=${statusCounts.ok}, stale_only=${statusCounts.stale_only}, no_data=${statusCounts.no_data}, error=${statusCounts.error}), Vaneform credits=${vaneformCreditsCharged}, Apify PPE events=${apifyEventsCharged}, chargeLimitReached=${chargeLimitReached}.`,
  );

  return summary;
}
