import { useMemo } from "react";
import { type ServiceDetail } from "../../api";
import { ServiceNav } from "../../generic/ServiceNav";

export const BASE = "/s/s3";
export const bucketHref = (b: string, prefix = "") => `${BASE}/buckets/${encodeURIComponent(b)}${prefix ? `?prefix=${encodeURIComponent(prefix)}` : ""}`;
export const objectHref = (b: string, key: string) => `${BASE}/buckets/${encodeURIComponent(b)}/object?key=${encodeURIComponent(key)}`;
export const s3Uri = (b: string, key = "") => `s3://${b}/${key}`;

export function formatBytes(n: number | undefined | null): string {
  if (n === undefined || n === null) return "-";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${i ? v.toFixed(1) : v} ${u[i]}`;
}

export function formatDate(v: unknown): string {
  if (!v) return "-";
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? String(v) : d.toLocaleString();
}

/** S3 bucket naming rules (general purpose buckets). Returns an error message or null. */
export function bucketNameError(n: string): string | null {
  if (n.length < 3 || n.length > 63) return "Bucket name must be between 3 and 63 characters long.";
  if (!/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(n)) return "Use only lowercase letters, numbers, dots (.) and hyphens (-); start and end with a letter or number.";
  if (n.includes("..")) return "Bucket name must not contain two adjacent periods.";
  if (/^\d+\.\d+\.\d+\.\d+$/.test(n)) return "Bucket name must not be formatted as an IP address.";
  if (n.startsWith("xn--") || n.endsWith("-s3alias") || n.endsWith("--ol-s3")) return "Bucket name uses a reserved prefix or suffix.";
  return null;
}

export function S3Nav({ svc }: { svc: ServiceDetail }) {
  const extra = useMemo(() => [{ type: "link" as const, text: "Buckets", href: BASE }], []);
  return <ServiceNav svc={svc} extra={extra} />;
}

export async function copyText(t: string) {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    return false;
  }
}
