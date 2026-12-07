// "Fill example values": working sample input for any operation.
// Order: curated example (data/examples.json) > existing resources the field refers to
// (e.g. VpcId -> an existing VPC) > rules by field name/type. Only empty fields are filled,
// and options known not to work on this emulator are never filled.
import { api, type InputShape, type ResourceDef, type ServiceDetail, type ShapeDef } from "../api";
import { getService } from "./hooks";
import { extractItems } from "./ResourceList";
import { isEmpty } from "./ShapeForm";

/* eslint-disable @typescript-eslint/no-explicit-any */
type V = any;

export interface FillResult {
  value: Record<string, V>;
  filled: string[];
  unresolved: string[];
}

const rand = () => Math.random().toString(36).slice(2, 7);

/** Cross-service references commonly required by create operations. */
const CROSS: { re: RegExp; service: string; resource: string; field: "id" | "arn" }[] = [
  { re: /^(Role|RoleArn|ExecutionRoleArn|ServiceRoleArn|roleArn|executionRoleArn|IamRoleArn)$/, service: "iam", resource: "Role", field: "arn" },
  { re: /^(KmsKeyId|KMSKeyId|kmsKeyId|TargetKeyId|KeyId)$/, service: "kms", resource: "Key", field: "id" },
  { re: /^(TopicArn)$/, service: "sns", resource: "Topic", field: "arn" },
];

const PREFERRED_ENUM = ["default", "standard", "STANDARD", "String", "PAY_PER_REQUEST", "gp3", "t3.micro", "t2.micro", "ENABLED", "Enabled", "python3.12", "nodejs20.x"];

function nameFor(op: string, max?: number) {
  const noun = op.replace(/^(Create|Put|Register|Run|Allocate|Import|Start)/, "").replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
  let n = `clouddeck-${noun || "example"}-${rand()}`;
  if (max && n.length > max) n = `cd-${rand()}`.slice(0, max);
  return n;
}

function ipToInt(ip: string): number {
  return ip.split(".").reduce((a, o) => a * 256 + Number(o), 0);
}
function cidrRange(c: string): [number, number] | null {
  const m = c.match(/^(\d+\.\d+\.\d+\.\d+)\/(\d+)$/);
  if (!m) return null;
  const size = 2 ** (32 - Number(m[2]));
  const start = Math.floor(ipToInt(m[1]) / size) * size;
  return [start, start + size - 1];
}
function intToIp(n: number): string {
  return [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join(".");
}

/** A free /24 (or smaller) inside the VPC, avoiding its existing subnets. */
function subnetIn(vpcCidr: string | undefined, taken: string[]): string {
  const vr = vpcCidr ? cidrRange(vpcCidr) : null;
  if (!vr) return "10.0.1.0/24";
  const prefix = Math.max(24, Number(vpcCidr!.split("/")[1]) + 2);
  const size = 2 ** (32 - Math.min(prefix, 28));
  const used = taken.map(cidrRange).filter(Boolean) as [number, number][];
  const blocks: number[] = [];
  for (let s = vr[0]; s + size - 1 <= vr[1]; s += size) {
    if (!used.some(([a, b]) => s <= b && s + size - 1 >= a)) blocks.push(s);
  }
  if (!blocks.length) return vpcCidr!;
  const pick = blocks[Math.floor(Math.random() * Math.min(blocks.length, 64))];
  return `${intToIp(pick)}/${Math.min(prefix, 28)}`;
}

function scalarFor(name: string, def: ShapeDef, op: string, ctx: Ctx): V {
  if (def.type === "boolean") return false;
  if (["integer", "long", "float", "double"].includes(def.type)) {
    if (/Port$/i.test(name)) return 443;
    if (/(Count|Capacity|Units)$/i.test(name)) return Math.max(def.min ?? 1, 1);
    if (/Size$/i.test(name)) return Math.max(def.min ?? 1, 8);
    return def.min !== undefined && def.min > 0 ? def.min : 1;
  }
  if (def.type === "timestamp") return new Date().toISOString();
  if (def.type === "blob") return "hello from CloudDeck";
  if (def.enum?.length) return PREFERRED_ENUM.find((p) => def.enum!.includes(p)) ?? def.enum[0];
  // strings
  let s: string;
  if (/cidr/i.test(name)) s = /ipv6/i.test(name) ? "" : ctx.vpcCidr ? subnetIn(ctx.vpcCidr, ctx.takenCidrs ?? []) : "10.0.0.0/16";
  else if (/AssumeRolePolicyDocument/i.test(name))
    s = JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "lambda.amazonaws.com" }, Action: "sts:AssumeRole" }] });
  else if (/PolicyDocument|^Policy$/i.test(name))
    s = JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "s3:GetObject", Resource: "*" }] });
  else if (/Description$/i.test(name)) s = "Created by CloudDeck";
  else if (/Email/i.test(name)) s = "user@example.com";
  else if (/Url$|Uri$/i.test(name)) s = "https://example.com";
  else if (/Password$/i.test(name)) s = `Cd-${rand()}${rand()}!9`;
  else if (/^Handler$/i.test(name)) s = "index.handler";
  else if (/AliasName$/.test(name)) s = `alias/${nameFor(op)}`;
  else if (/(Name|Identifier|Alias|Reference|Token|Title|Label)$/i.test(name) || name === "Name" || name === "name")
    s = name === "CallerReference" ? `clouddeck-${Date.now()}` : nameFor(op, def.max);
  else if (/^Key$/.test(name)) s = "example.txt";
  else if (/Expression$/i.test(name)) s = "rate(5 minutes)";
  else if (/(Id|Ids|Arn|Arns)$/.test(name)) return undefined; // must reference something real
  else s = "example";
  if (def.max && s.length > def.max) s = s.slice(0, def.max);
  if (def.min && s.length < def.min) s = s.padEnd(def.min, "0");
  return s || undefined;
}

interface Ctx {
  svc: ServiceDetail;
  endpoint: string;
  vpcCidr?: string;
  takenCidrs?: string[];
  cache: Map<string, Promise<V[]>>;
}

/** Remember the VPC's CIDR and its subnets' CIDRs so a new subnet doesn't overlap. */
async function useVpc(ctx: Ctx, vpc: V) {
  ctx.vpcCidr = vpc?.CidrBlock;
  const sub = ctx.svc.resources.find((r) => r.id === "Subnet" && !r.listRequires.length);
  if (sub && vpc?.VpcId) {
    const subs = await listItems(ctx, ctx.svc.name, sub);
    ctx.takenCidrs = subs.filter((x) => x?.VpcId === vpc.VpcId).map((x) => String(x.CidrBlock));
  }
}

async function listItems(ctx: Ctx, service: string, r: ResourceDef): Promise<V[]> {
  const k = `${service}/${r.id}`;
  if (!ctx.cache.has(k)) {
    ctx.cache.set(
      k,
      api
        .invoke(service, r.listOp, {}, { paginate: r.paginated, maxItems: 50 })
        .then((d) => extractItems(r, d))
        .catch(() => []),
    );
  }
  return ctx.cache.get(k)!;
}

/** An existing resource the field refers to (same service by exact field name, or CROSS). */
async function existingRef(name: string, ctx: Ctx): Promise<{ value: string; item: V } | undefined> {
  const singular = name.replace(/s$/, "");
  const usable = ctx.svc.resources.filter((r) => !r.listRequires.length && !r.itemIsScalar);
  const match = (f: string | null) => !!f && (f === name || f === singular);
  // The resource *identified* by this field first (VpcId -> Vpc), then ones that merely carry it.
  const base = name.replace(/(Id|Name|Arn)s?$/, "");
  const ranked = [
    ...usable.filter((r) => r.id === base && match(r.idField)), // VpcId -> Vpc (not VpcClassicLink)
    ...usable.filter((r) => r.id !== base && match(r.idField)),
    ...usable.filter((r) => !match(r.idField) && match(r.arnField)),
    ...usable.filter((r) => !match(r.idField) && !match(r.arnField) && r.columns.some(match)),
  ];
  for (const r of ranked) {
    const field = [r.idField, r.arnField, ...r.columns].find(match);
    if (!field || !/(Id|Name|Arn)$/.test(field)) continue;
    const items = await listItems(ctx, ctx.svc.name, r);
    // Prefer non-default VPCs etc. only when there is a choice; else take the first.
    const it = items.find((x) => x && x[field] && x.IsDefault !== true) ?? items.find((x) => x && x[field]);
    if (it) return { value: String(it[field]), item: it };
  }
  for (const c of CROSS) {
    if (!c.re.test(name)) continue;
    const svc = await getService(ctx.endpoint, c.service).catch(() => null);
    const r = svc?.resources.find((x) => x.id === c.resource);
    if (!svc || !r) continue;
    const items = await listItems(ctx, c.service, r);
    const f = c.field === "arn" ? r.arnField : r.idField;
    const it = items.find((x) => x && f && x[f]);
    if (it && f) return { value: String(it[f]), item: it };
  }
  return undefined;
}

export async function fillExample(
  shape: InputShape,
  svc: ServiceDetail,
  endpoint: string,
  current: Record<string, V>,
  skip: Set<string>,
): Promise<FillResult> {
  const filled: string[] = [];
  const unresolved: string[] = [];
  const ctx: Ctx = { svc, endpoint, cache: new Map() };
  const shapes = shape.shapes;
  const out: Record<string, V> = structuredClone(current ?? {});
  const op = shape.operation;
  if (!shape.root) return { value: out, filled, unresolved };
  const root = shapes[shape.root];
  const uniq = nameFor(op);

  // 1. Curated example for this operation.
  for (const [k, v] of Object.entries(shape.example ?? {})) {
    if (!isEmpty(out[k]) || skip.has(k)) continue;
    out[k] = JSON.parse(JSON.stringify(v).replaceAll("{name}", uniq));
    filled.push(k);
  }

  // Which top-level members to fill: required + first of each one-of group not yet satisfied.
  const want = new Set(root.required ?? []);
  for (const g of shape.constraints?.oneOf ?? []) if (g.every((m) => isEmpty(out[m]))) want.add(g[0]);

  // References first (VpcId before CidrBlock so the subnet lands inside the VPC).
  const order = [...want].sort((a, b) => Number(!/(Id|Ids|Arn|Arns)$/.test(a)) - Number(!/(Id|Ids|Arn|Arns)$/.test(b)));
  for (const m of order) {
    if (!isEmpty(out[m]) || skip.has(m)) {
      if (m === "VpcId" && out[m]) {
        const ref = await existingRef("VpcId", ctx);
        if (ref && ref.value === out[m]) await useVpc(ctx, ref.item);
      }
      continue;
    }
    const v = await fillMember(m, root.members![m].shape, shapes, op, ctx, 0, skip, m);
    if (v === undefined) unresolved.push(m);
    else {
      out[m] = v;
      filled.push(m);
    }
  }
  return { value: out, filled, unresolved };
}

async function fillMember(name: string, shapeName: string, shapes: Record<string, ShapeDef>, op: string, ctx: Ctx, depth: number, skip: Set<string>, path: string): Promise<V> {
  const def = shapes[shapeName];
  if (!def || depth > 5 || skip.has(path)) return undefined;
  if (def.type === "structure") {
    const o: Record<string, V> = {};
    for (const r of def.required ?? []) {
      const v = await fillMember(r, def.members![r].shape, shapes, op, ctx, depth + 1, skip, `${path}.${r}`);
      if (v === undefined) return undefined;
      o[r] = v;
    }
    return o;
  }
  if (def.type === "list") {
    const ref = /(Ids|Arns|Names)$/.test(name) ? await existingRef(name, ctx) : undefined;
    if (ref) return [ref.value];
    const v = await fillMember(name.replace(/s$/, ""), def.member!, shapes, op, ctx, depth + 1, skip, `${path}[]`);
    return v === undefined ? undefined : [v];
  }
  if (def.type === "map") return {};
  if (def.type === "string" && !def.enum && /(Id|Arn|Name)$/.test(name)) {
    const ref = await existingRef(name, ctx);
    if (ref) {
      if (name === "VpcId") await useVpc(ctx, ref.item);
      // Create ops get a fresh name; other ops (Get/Describe/Update/Delete...) target an existing one.
      const creates = /^(Create|Put|Register|Run|Allocate|Import|Start)/.test(op);
      if (/(Id|Arn)$/.test(name) || !creates) return ref.value;
    }
  }
  return scalarFor(name, def, op, ctx);
}
