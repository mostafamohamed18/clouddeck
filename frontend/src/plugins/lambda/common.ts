import { api } from "../../api";
import type { Service } from "../kit";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const B = "/s/lambda";
export const S: Service = {
  name: "lambda",
  short: "Lambda",
  nav: [
    { text: "Functions", href: B },
    { text: "Layers", href: `${B}/r/Layer` },
    { text: "Event source mappings", href: `${B}/r/EventSourceMapping` },
  ],
};
export const lam = <T = any>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("lambda", op, params);
export const fnHref = (n: string) => `${B}/functions/${encodeURIComponent(n)}`;

export interface CodeFile {
  path: string;
  size?: number;
  text?: string;
  base64?: string;
}
export async function zipFiles(files: CodeFile[]): Promise<{ $base64: string }> {
  return (await api.post<{ zip: { $base64: string } }>("/api/plugins/lambda/zip", { files })).zip;
}

/** Starter code per runtime family; the handler setting must match. */
export const TEMPLATES: Record<string, { file: string; handler: string; code: string }> = {
  python: {
    file: "lambda_function.py",
    handler: "lambda_function.lambda_handler",
    code: `import json


def lambda_handler(event, context):
    print("Received event:", json.dumps(event))
    return {
        "statusCode": 200,
        "body": json.dumps({"message": "Hello from CloudDeck", "input": event}),
    }
`,
  },
  nodejs: {
    file: "index.mjs",
    handler: "index.handler",
    code: `export const handler = async (event) => {
  console.log("Received event:", JSON.stringify(event));
  return {
    statusCode: 200,
    body: JSON.stringify({ message: "Hello from CloudDeck", input: event }),
  };
};
`,
  },
  ruby: {
    file: "lambda_function.rb",
    handler: "lambda_function.lambda_handler",
    code: `require 'json'

def lambda_handler(event:, context:)
  puts "Received event: #{event.to_json}"
  { statusCode: 200, body: { message: 'Hello from CloudDeck', input: event }.to_json }
end
`,
  },
};
export const RUNTIMES = ["python3.13", "python3.12", "python3.11", "python3.10", "nodejs22.x", "nodejs20.x", "nodejs18.x", "ruby3.3", "ruby3.2", "java21", "java17", "dotnet8", "provided.al2023", "provided.al2"];
export const family = (rt: string) => rt.replace(/[\d.]+.*$/, "").replace(/x$/, "");
export function language(path: string): "python" | "javascript" | "ruby" | "json" | "yaml" | "text" | "sh" | "java" {
  const ext = path.split(".").pop()?.toLowerCase();
  return ({ py: "python", js: "javascript", mjs: "javascript", cjs: "javascript", ts: "javascript", rb: "ruby", json: "json", yml: "yaml", yaml: "yaml", sh: "sh", java: "java" } as const)[ext ?? ""] ?? "text";
}
export const b64decodeUtf8 = (s: string) => {
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
  } catch {
    return s;
  }
};
export function fileToBase64(f: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",", 2)[1] ?? "");
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
}
