import { useCallback, useEffect, useRef, useState } from "react";
import { api, type InputShape, type ServiceDetail } from "../api";
import { useApp } from "../state";

const serviceCache = new Map<string, Promise<ServiceDetail>>();
const shapeCache = new Map<string, Promise<InputShape>>();

export function getService(endpoint: string, name: string, fresh = false): Promise<ServiceDetail> {
  const k = `${endpoint}/${name}`;
  if (fresh || !serviceCache.has(k)) {
    const p = api.get<ServiceDetail>(`/api/services/${encodeURIComponent(name)}`);
    p.catch(() => serviceCache.delete(k));
    serviceCache.set(k, p);
  }
  return serviceCache.get(k)!;
}

export function getShape(service: string, op: string, fresh = false): Promise<InputShape> {
  const k = `${service}/${op}`;
  if (fresh || !shapeCache.has(k)) {
    const p = api.get<InputShape>(`/api/services/${encodeURIComponent(service)}/operations/${encodeURIComponent(op)}`);
    p.catch(() => shapeCache.delete(k));
    shapeCache.set(k, p);
  }
  return shapeCache.get(k)!;
}

export function clearShapeCache() {
  shapeCache.clear();
}

export function useService(name: string | undefined) {
  const { endpoint, epoch } = useApp();
  const [svc, setSvc] = useState<ServiceDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!name || !endpoint) return;
    let live = true;
    setError(null);
    getService(endpoint, name)
      .then((s) => live && setSvc(s))
      .catch((e) => live && setError(e));
    return () => {
      live = false;
    };
  }, [name, endpoint, epoch]);
  return { svc: svc?.name === name ? svc : null, error };
}

export function useShape(service: string | undefined, op: string | null | undefined) {
  const { endpoint } = useApp();
  const [shape, setShape] = useState<InputShape | null>(null);
  const [error, setError] = useState<unknown>(null);
  /** Re-read after the backend learned something (e.g. a feature gap); keeps the form value. */
  const refresh = useCallback(() => {
    if (service && op) getShape(service, op, true).then(setShape).catch(() => undefined);
  }, [service, op]);
  useEffect(() => {
    if (!service || !op) {
      setShape(null);
      return;
    }
    let live = true;
    setShape(null);
    getShape(service, op)
      .then((s) => live && setShape(s))
      .catch((e) => live && setError(e));
    return () => {
      live = false;
    };
  }, [service, op, endpoint]);
  return { shape, error, refresh };
}

/** Run an async loader, re-running on deps and on endpoint/region change. */
export function useLoader<T>(fn: () => Promise<T>, deps: unknown[]) {
  const { epoch } = useApp();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const run = useCallback(() => {
    const my = ++seq.current;
    setLoading(true);
    setError(null);
    fn()
      .then((d) => my === seq.current && setData(d))
      .catch((e) => {
        if (my === seq.current) {
          setError(e);
          setData(null);
        }
      })
      .finally(() => my === seq.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, epoch]);
  useEffect(() => {
    if (epoch > 0) run();
  }, [run, epoch]);
  return { data, error, loading, reload: run, setData };
}
