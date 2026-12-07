// Plain JSON <-> DynamoDB attribute values.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type AV = Record<string, any>;

export function unmarshal(av: AV): any {
  if (!av || typeof av !== "object") return av;
  if ("S" in av) return av.S;
  if ("N" in av) return Number(av.N);
  if ("BOOL" in av) return av.BOOL;
  if ("NULL" in av) return null;
  if ("L" in av) return av.L.map(unmarshal);
  if ("M" in av) return unmarshalItem(av.M);
  if ("SS" in av) return [...av.SS];
  if ("NS" in av) return av.NS.map(Number);
  if ("B" in av) return av.B;
  if ("BS" in av) return [...av.BS];
  return av;
}
export function unmarshalItem(item: Record<string, AV>): Record<string, any> {
  return Object.fromEntries(Object.entries(item ?? {}).map(([k, v]) => [k, unmarshal(v)]));
}
export function marshal(v: any): AV {
  if (v === null || v === undefined) return { NULL: true };
  if (typeof v === "string") return { S: v };
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error(`Invalid number ${v}`);
    return { N: String(v) };
  }
  if (typeof v === "boolean") return { BOOL: v };
  if (Array.isArray(v)) return { L: v.map(marshal) };
  if (typeof v === "object") return { M: marshalItem(v) };
  throw new Error(`Unsupported value ${String(v)}`);
}
export function marshalItem(o: Record<string, any>): Record<string, AV> {
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, marshal(v)]));
}
/** Short display of an attribute value in a table cell. */
export function cellText(av: AV | undefined): string {
  if (av === undefined) return "";
  const v = unmarshal(av);
  return typeof v === "object" && v !== null ? JSON.stringify(v) : String(v);
}
/** Attribute value for a key given as text, by the key's declared type (S | N | B). */
export function keyValue(type: string, text: string): AV {
  return type === "N" ? { N: String(Number(text)) } : type === "B" ? { B: text } : { S: text };
}
