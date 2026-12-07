import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { FlashbarProps } from "@cloudscape-design/components/flashbar";
import { api, setApiContext, type Meta, type ServiceSummary } from "./api";
import { setDarkMode } from "./theme";
import { clearShapeCache } from "./generic/hooks";

const LS = {
  endpoint: "clouddeck.endpoint",
  region: "clouddeck.region",
  favorites: "clouddeck.favorites",
  recent: "clouddeck.recent",
  dark: "clouddeck.dark",
};

function load<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
}
function save(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or disabled */
  }
}

export interface Flash {
  type: FlashbarProps.Type;
  content: ReactNode;
  header?: ReactNode;
}

interface AppState {
  meta: Meta | null;
  metaError: string | null;
  endpoint: string;
  region: string;
  setEndpoint: (e: string) => void;
  setRegion: (r: string) => void;
  services: ServiceSummary[];
  serviceMap: Record<string, ServiceSummary>;
  reloadServices: () => void;
  favorites: string[];
  toggleFavorite: (s: string) => void;
  recent: string[];
  visit: (s: string) => void;
  dark: boolean;
  setDark: (d: boolean) => void;
  flashes: FlashbarProps.MessageDefinition[];
  flash: (f: Flash) => void;
  /** bumps when endpoint/region change, so pages refetch */
  epoch: number;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [endpoint, setEndpointS] = useState<string>(load(LS.endpoint, ""));
  const [region, setRegionS] = useState<string>(load(LS.region, ""));
  const [services, setServices] = useState<ServiceSummary[]>([]);
  const [favorites, setFavorites] = useState<string[]>(load(LS.favorites, ["s3", "ec2", "lambda", "dynamodb", "iam"]));
  const [recent, setRecent] = useState<string[]>(load(LS.recent, []));
  const [dark, setDarkS] = useState<boolean>(load(LS.dark, false));
  const [flashes, setFlashes] = useState<FlashbarProps.MessageDefinition[]>([]);
  const [epoch, setEpoch] = useState(0);

  useEffect(() => setDarkMode(dark), [dark]);

  useEffect(() => {
    api
      .get<Meta>("/api/meta")
      .then((m) => {
        setMeta(m);
        const ep = m.endpoints.find((e) => e.name === endpoint) ? endpoint : m.defaultEndpoint;
        const epInfo = m.endpoints.find((e) => e.name === ep);
        const rg = region && m.regions.includes(region) ? region : epInfo?.region || "us-east-1";
        setApiContext(ep, rg);
        setEndpointS(ep);
        setRegionS(rg);
        setEpoch((x) => x + 1);
      })
      .catch((e) => setMetaError(String(e.message ?? e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reloadServices = useCallback(() => {
    api.get<ServiceSummary[]>("/api/services").then(setServices).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (epoch > 0) reloadServices();
  }, [epoch, reloadServices]);

  const setEndpoint = useCallback(
    (e: string) => {
      const info = meta?.endpoints.find((x) => x.name === e);
      const rg = info?.region || region;
      setApiContext(e, rg);
      clearShapeCache();
      setEndpointS(e);
      setRegionS(rg);
      save(LS.endpoint, e);
      save(LS.region, rg);
      setEpoch((x) => x + 1);
    },
    [meta, region],
  );
  const setRegion = useCallback(
    (r: string) => {
      setApiContext(endpoint, r);
      setRegionS(r);
      save(LS.region, r);
      setEpoch((x) => x + 1);
    },
    [endpoint],
  );
  const toggleFavorite = useCallback((s: string) => {
    setFavorites((f) => {
      const n = f.includes(s) ? f.filter((x) => x !== s) : [...f, s];
      save(LS.favorites, n);
      return n;
    });
  }, []);
  const visit = useCallback((s: string) => {
    setRecent((r) => {
      if (r[0] === s) return r;
      const n = [s, ...r.filter((x) => x !== s)].slice(0, 10);
      save(LS.recent, n);
      return n;
    });
  }, []);
  const setDark = useCallback((d: boolean) => {
    setDarkS(d);
    save(LS.dark, d);
  }, []);
  const flash = useCallback((f: Flash) => {
    const id = `${Date.now()}-${Math.random()}`;
    const dismiss = () => setFlashes((all) => all.filter((x) => x.id !== id));
    setFlashes((all) => [...all.slice(-3), { ...f, id, dismissible: true, onDismiss: dismiss }]);
    if (f.type === "success" || f.type === "info") setTimeout(dismiss, 8000);
  }, []);

  const serviceMap = useMemo(() => Object.fromEntries(services.map((s) => [s.name, s])), [services]);

  const value: AppState = {
    meta, metaError, endpoint, region, setEndpoint, setRegion, services, serviceMap, reloadServices,
    favorites, toggleFavorite, recent, visit, dark, setDark, flashes, flash, epoch,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
