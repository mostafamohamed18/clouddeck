import { Navigate, useLocation } from "react-router-dom";

/** Send a generic item link (/s/x/r/Type/item?Field=…) to a hand-built page. */
export function RedirectItem({ field, to, fallback }: { field: string | string[]; to: (v: string) => string; fallback: string }) {
  const q = new URLSearchParams(useLocation().search);
  const v = (Array.isArray(field) ? field : [field]).map((f) => q.get(f)).find(Boolean);
  return <Navigate to={v ? to(v) : fallback} replace />;
}
