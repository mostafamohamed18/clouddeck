import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Health } from "../api";
import { useApp } from "../state";
import { Logo } from "./Logo";
import { TopMenu } from "./Menu";
import { GlobalSearch } from "./Search";
import { ServicesMenu } from "./ServicesMenu";

function Dot({ ok }: { ok: boolean | null }) {
  return <span className={`cd-dot ${ok === null ? "" : ok ? "cd-dot--ok" : "cd-dot--bad"}`} aria-hidden="true" />;
}

export function TopBar() {
  const { meta, endpoint, setEndpoint, region, setRegion, favorites, serviceMap, dark, setDark, epoch } = useApp();
  const [health, setHealth] = useState<Record<string, Health>>({});
  const [account, setAccount] = useState<string | null>(null);
  const [user, setUser] = useState<string | null>(null);

  useEffect(() => {
    if (!meta) return;
    api.get<Health[]>("/api/health/all").then((hs) => setHealth(Object.fromEntries(hs.map((h) => [h.name, h])))).catch(() => undefined);
    api.get<{ user: string | null }>("/api/auth/me").then((m) => setUser(m.user)).catch(() => undefined);
  }, [meta, epoch]);
  useEffect(() => {
    if (!meta) return;
    setAccount(null);
    api
      .invoke<{ Account?: string }>("sts", "GetCallerIdentity")
      .then((r) => setAccount(r.Account ?? null))
      .catch(() => setAccount(null));
  }, [meta, epoch]);

  const cur = health[endpoint];
  const curInfo = meta?.endpoints.find((e) => e.name === endpoint);

  return (
    <header id="cd-header" className="cd-header">
      <div className="cd-topbar">
        <Link to="/" className="cd-brand" aria-label="CloudDeck home">
          <Logo />
          <span>CloudDeck</span>
        </Link>
        <ServicesMenu />
        <GlobalSearch />
        <div className="cd-topbar-right">
          <TopMenu
            testId="endpoint-menu"
            ariaLabel="Switch endpoint"
            label={
              <span className="cd-endpoint">
                <Dot ok={cur ? cur.healthy : null} />
                {endpoint || "…"}
                {cur?.healthy && <span className="cd-endpoint-type">{cur.type}</span>}
              </span>
            }
          >
            {(close) => (
              <div className="cd-list" role="menu">
                <div className="cd-list-head">Endpoints</div>
                {meta?.endpoints.map((e) => (
                  <button
                    key={e.name}
                    type="button"
                    role="menuitemradio"
                    aria-checked={e.name === endpoint}
                    className={`cd-list-item${e.name === endpoint ? " cd-list-item--on" : ""}`}
                    onClick={() => {
                      setEndpoint(e.name);
                      close();
                    }}
                  >
                    <Dot ok={health[e.name] ? health[e.name].healthy : null} />
                    <span>
                      <strong>{e.name}</strong>
                      <small>
                        {e.url} · {health[e.name]?.healthy ? health[e.name].type : health[e.name] ? "unreachable" : "…"}
                      </small>
                    </span>
                  </button>
                ))}
                <div className="cd-list-foot">Endpoints are configured in config.toml</div>
              </div>
            )}
          </TopMenu>
          <TopMenu testId="region-menu" ariaLabel="Select region" label={<span>{region || "region"}</span>}>
            {(close) => (
              <div className="cd-list cd-list--scroll" role="menu">
                <div className="cd-list-head">Regions</div>
                {meta?.regions.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="menuitemradio"
                    aria-checked={r === region}
                    className={`cd-list-item${r === region ? " cd-list-item--on" : ""}`}
                    onClick={() => {
                      setRegion(r);
                      close();
                    }}
                  >
                    <span>{r}</span>
                    {r === curInfo?.region && <small className="cd-muted-inv">default</small>}
                  </button>
                ))}
              </div>
            )}
          </TopMenu>
          <TopMenu testId="account-menu" ariaLabel="Account" label={<span>{user ?? "Account"}{account ? ` @ ${account}` : ""}</span>}>
            {(close) => (
              <div className="cd-list" role="menu">
                <div className="cd-list-head">Account</div>
                <div className="cd-list-kv">
                  <span>Account ID</span>
                  <code>{account ?? "unknown"}</code>
                </div>
                {user && (
                  <div className="cd-list-kv">
                    <span>Signed in as</span>
                    <code>{user}</code>
                  </div>
                )}
                {meta?.readOnly && <div className="cd-list-kv"><span>Mode</span><code>read-only</code></div>}
                <button type="button" role="menuitemcheckbox" aria-checked={dark} className="cd-list-item" onClick={() => setDark(!dark)}>
                  <span>{dark ? "☾" : "☀"} Dark mode: {dark ? "on" : "off"}</span>
                </button>
                {meta?.authEnabled && user && (
                  <button
                    type="button"
                    className="cd-list-item"
                    onClick={() => {
                      close();
                      api.post("/api/auth/logout").finally(() => location.assign("/login"));
                    }}
                  >
                    <span>Sign out</span>
                  </button>
                )}
              </div>
            )}
          </TopMenu>
        </div>
      </div>
      <nav className="cd-favbar" aria-label="Favorites">
        {favorites.length === 0 && <span className="cd-favbar-empty">Star services to pin them here</span>}
        {favorites.map((f) => (
          <Link key={f} to={`/s/${f}`} className="cd-fav">
            {serviceMap[f]?.shortName ?? f}
          </Link>
        ))}
      </nav>
    </header>
  );
}

export function Footer() {
  const { meta } = useApp();
  return (
    <footer id="cd-footer" className="cd-footer">
      <span>
        CloudDeck {meta?.version ?? ""} · Apache-2.0
        {meta?.registry?.emulatorVersion ? ` · registry from emulator ${meta.registry.emulatorVersion}` : ""}
      </span>
      <span>Not affiliated with or endorsed by Amazon Web Services. Amazon Web Services and AWS are trademarks of Amazon.com, Inc.</span>
    </footer>
  );
}
