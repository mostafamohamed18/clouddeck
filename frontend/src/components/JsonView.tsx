import { useMemo } from "react";

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Read-only, lightly highlighted JSON. Highlighting works on escaped text only. */
export function JsonView({ value, testId }: { value: unknown; testId?: string }) {
  const html = useMemo(() => {
    const text = esc(JSON.stringify(value ?? null, null, 2) ?? "null");
    return text.replace(
      /("(?:\\.|[^"\\])*")(\s*:)?|\b(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)\b/g,
      (_m, str: string | undefined, colon: string | undefined, lit: string | undefined) => {
        if (str !== undefined) return colon ? `<span class="k">${str}</span>${colon}` : `<span class="s">${str}</span>`;
        return `<span class="n">${lit}</span>`;
      },
    );
  }, [value]);
  return <pre className="cd-json" data-testid={testId} dangerouslySetInnerHTML={{ __html: html }} />;
}
