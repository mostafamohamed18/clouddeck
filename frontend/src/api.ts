// Thin client for the CloudDeck backend. Endpoint/region travel as headers so that
// every page follows the switchers in the top bar.
export interface ApiErrorBody {
  code: string;
  message: string;
  http: number;
  notSupported?: boolean;
  /** 501 for a feature/option of the operation, not the whole operation */
  partial?: boolean;
  unreachable?: boolean;
  upstreamMessage?: string;
}

export class ApiError extends Error {
  code: string;
  http: number;
  notSupported: boolean;
  partial: boolean;
  upstreamMessage: string;
  unreachable: boolean;
  constructor(b: ApiErrorBody) {
    super(b.message);
    this.code = b.code;
    this.http = b.http;
    this.notSupported = !!b.notSupported;
    this.partial = !!b.partial;
    this.upstreamMessage = b.upstreamMessage ?? "";
    this.unreachable = !!b.unreachable;
  }
}

const ctx = { endpoint: "", region: "" };
export function setApiContext(endpoint: string, region: string) {
  ctx.endpoint = endpoint;
  ctx.region = region;
}

/** URL for a plain link (e.g. a download): endpoint/region go in the query, as links can't send headers. */
export function linkUrl(path: string, params: Record<string, string>): string {
  const q = new URLSearchParams(params);
  if (ctx.endpoint) q.set("endpoint", ctx.endpoint);
  if (ctx.region) q.set("region", ctx.region);
  return `${path}?${q}`;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { "X-CloudDeck": "1" };
  if (ctx.endpoint) headers["X-CloudDeck-Endpoint"] = ctx.endpoint;
  if (ctx.region) headers["X-CloudDeck-Region"] = ctx.region;
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    const payload = body === undefined ? undefined : form ? body : JSON.stringify(body);
    res = await fetch(path, { method, headers, body: payload, credentials: "same-origin" });
  } catch (e) {
    throw new ApiError({ code: "NetworkError", message: `CloudDeck server unreachable: ${e}`, http: 0, unreachable: true });
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = (data as { error?: ApiErrorBody } | null)?.error;
    if (res.status === 401 && err?.code === "Unauthenticated" && !location.pathname.startsWith("/login")) {
      location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    }
    throw new ApiError(err ?? { code: `HTTP${res.status}`, message: text.slice(0, 300) || res.statusText, http: res.status });
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  /** multipart upload (FormData) */
  upload: <T>(path: string, form: FormData) => request<T>("POST", path, form),
  invoke: async <T = Record<string, unknown>>(
    service: string,
    op: string,
    params: Record<string, unknown> = {},
    opts: { paginate?: boolean; maxItems?: number } = {},
  ): Promise<T> => {
    const r = await request<{ result: T }>("POST", `/api/invoke/${encodeURIComponent(service)}/${encodeURIComponent(op)}`, {
      params,
      ...opts,
    });
    return r.result;
  },
};

// ---------------------------------------------------------------- types
export interface EndpointInfo {
  name: string;
  url: string;
  type: string;
  region: string;
}
/** GET /api/auth/me: the only API answered before login. */
export interface AuthMe {
  authEnabled: boolean;
  user: string | null;
}
export interface Meta {
  version: string;
  readOnly: boolean;
  authEnabled: boolean;
  defaultEndpoint: string;
  endpoints: EndpointInfo[];
  regions: string[];
  registry: { emulatorVersion?: string; generatedAt?: string };
}
export interface Health {
  name: string;
  url: string;
  reachable: boolean;
  healthy: boolean;
  type: string;
  detail: unknown;
  credentialSource: string | null;
  caBundle: string | null;
  region: string;
}
export type SupportStatus = "supported" | "unsupported" | "unknown" | "inconclusive" | "unprobed" | "error";
export interface ServiceSummary {
  name: string;
  fullName: string;
  shortName: string;
  category: string;
  status: SupportStatus;
}
export interface ResourceDef {
  id: string;
  label: string;
  singular: string;
  listOp: string;
  listRequires: string[];
  itemKey: string;
  itemIsScalar: boolean;
  paginated: boolean;
  columns: string[];
  idField: string | null;
  arnField: string | null;
  getOp: string | null;
  createOp: string | null;
  updateOp: string | null;
  deleteOp: string | null;
  tagsOp: string | null;
  fieldMap: Record<string, Record<string, string>>;
  /** extra optional params an op needs to be useful, e.g. {AttributeNames: ["All"]} */
  defaults: Record<string, Record<string, unknown>>;
}
export interface OperationInfo {
  name: string;
  read: boolean;
  status: SupportStatus;
  paginated: boolean;
  doc: string;
  streamingOutput: boolean;
}
export interface ServiceDetail extends ServiceSummary {
  apiVersion: string;
  protocol: string;
  global: boolean;
  resources: ResourceDef[];
  operations: OperationInfo[];
}
export interface ShapeDef {
  type: string;
  required?: string[];
  members?: Record<string, { shape: string; doc: string; sensitive: boolean }>;
  member?: string;
  key?: string;
  value?: string;
  enum?: string[];
  min?: number;
  max?: number;
  pattern?: string;
}
export interface InputShape {
  operation: string;
  root: string | null;
  shapes: Record<string, ShapeDef>;
  doc: string;
  read: boolean;
  /** rules the API model can't express; oneOf: at least one member per group */
  constraints?: { oneOf?: string[][] };
  /** curated working example (data/examples.json); "{name}" = generated name */
  example?: Record<string, unknown>;
  /** options of this operation confirmed not to work on the connected emulator */
  featureGaps?: FeatureGap[];
}
export interface FeatureGap {
  feature: string;
  /** input member paths, e.g. "VpcEncryptionControl" or "NetworkInterfaces[].Foo"; [] = unmapped */
  members: string[];
  message: string;
  learnedAt: number;
}
