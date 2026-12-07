import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type ServiceSummary } from "../api";
import { useApp } from "../state";
import { shortId } from "../util";

interface ResHit {
  service: string;
  resource: string;
  label: string;
  id: string | null;
  arn: string | null;
}

export function GlobalSearch() {
  const { epoch } = useApp();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<{ services: ServiceSummary[]; resources: ResHit[] }>({ services: [], resources: [] });
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    const onDoc = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDoc);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDoc);
    };
  }, []);

  useEffect(() => {
    if (!q.trim()) {
      setHits({ services: [], resources: [] });
      return;
    }
    setLoading(true);
    const t = setTimeout(() => {
      api
        .get<{ services: ServiceSummary[]; resources: ResHit[] }>(`/api/search?q=${encodeURIComponent(q)}`)
        .then((h) => {
          setHits(h);
          setActive(0);
        })
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 200);
    return () => clearTimeout(t);
  }, [q, epoch]);

  const all = [
    ...hits.services.map((s) => ({ key: `s:${s.name}`, to: `/s/${s.name}`, title: s.shortName, sub: s.fullName, kind: "Service" })),
    ...hits.resources.map((r) => ({
      key: `r:${r.service}:${r.resource}:${r.id ?? r.arn}`,
      to: `/s/${r.service}/r/${r.resource}?filter=${encodeURIComponent(shortId(r.id ?? r.arn ?? ""))}`,
      title: shortId(r.id ?? r.arn ?? ""),
      sub: `${r.service} · ${r.label}`,
      kind: "Resource",
    })),
  ];
  const go = (to: string) => {
    setOpen(false);
    setQ("");
    input.current?.blur();
    nav(to);
  };

  return (
    <div className="cd-search" ref={box}>
      <span className="cd-search-icon" aria-hidden="true">⌕</span>
      <input
        ref={input}
        type="search"
        placeholder="Search services and resources  [/]"
        aria-label="Search services and resources"
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, all.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && all[active]) {
            go(all[active].to);
          } else if (e.key === "Escape") {
            setOpen(false);
            input.current?.blur();
          }
        }}
      />
      {open && q.trim() && (
        <div className="cd-search-pop" role="listbox">
          {loading && all.length === 0 && <div className="cd-search-empty">Searching…</div>}
          {!loading && all.length === 0 && <div className="cd-search-empty">No matches</div>}
          {["Service", "Resource"].map((kind) => {
            const rows = all.filter((x) => x.kind === kind);
            if (!rows.length) return null;
            return (
              <div key={kind}>
                <div className="cd-search-head">{kind === "Service" ? "Services" : "Resources"}</div>
                {rows.map((x) => {
                  const idx = all.indexOf(x);
                  return (
                    <button
                      type="button"
                      key={x.key}
                      role="option"
                      aria-selected={idx === active}
                      className={`cd-search-item${idx === active ? " cd-search-item--on" : ""}`}
                      onMouseEnter={() => setActive(idx)}
                      onClick={() => go(x.to)}
                    >
                      <span className="cd-search-title">{x.title}</span>
                      <span className="cd-search-sub">{x.sub}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
