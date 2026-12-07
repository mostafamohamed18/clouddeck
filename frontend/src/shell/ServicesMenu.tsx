import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ServiceSummary } from "../api";
import { useApp } from "../state";
import { TopMenu } from "./Menu";

const GROUPS = ["Recently visited", "Favorites", "All services"];

export function Star({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      className={`cd-star${on ? " cd-star--on" : ""}`}
      aria-pressed={on}
      aria-label={`${on ? "Remove" : "Add"} ${label} ${on ? "from" : "to"} favorites`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
    >
      {on ? "★" : "☆"}
    </button>
  );
}

export function statusBadge(s: ServiceSummary) {
  if (s.status === "unsupported") return <span className="cd-badge cd-badge--grey">Not supported</span>;
  if (s.status !== "supported") return <span className="cd-badge cd-badge--grey">Unverified</span>;
  return null;
}

export function ServicesMenu() {
  const { services, serviceMap, favorites, toggleFavorite, recent } = useApp();
  const [group, setGroup] = useState("Recently visited");
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState(false);

  const categories = useMemo(() => {
    const c = new Set(services.map((s) => s.category));
    return [...c].filter((x) => x !== "Other").sort().concat(c.has("Other") ? ["Other"] : []);
  }, [services]);

  const shown: ServiceSummary[] = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (f)
      return services
        .filter((s) => `${s.name} ${s.fullName} ${s.shortName}`.toLowerCase().includes(f))
        .sort((a, b) => Number(a.status !== "supported") - Number(b.status !== "supported"));
    if (group === "Recently visited") return recent.map((n) => serviceMap[n]).filter(Boolean);
    if (group === "Favorites") return favorites.map((n) => serviceMap[n]).filter(Boolean);
    if (group === "All services") return services;
    return services.filter((s) => s.category === group);
  }, [filter, group, services, serviceMap, recent, favorites]);

  return (
    <TopMenu label={<span className="cd-services-label">Services</span>} align="left" testId="services-menu"
      open={open} onOpenChange={setOpen}>
      {(close) => (
        <div className="cd-mega" role="dialog" aria-label="Services">
          <div className="cd-mega-side">
            <input
              className="cd-mega-filter"
              placeholder="Search services"
              aria-label="Filter services"
              value={filter}
              autoFocus
              onChange={(e) => setFilter(e.target.value)}
            />
            <ul>
              {GROUPS.concat(categories).map((g) => (
                <li key={g}>
                  <button
                    type="button"
                    className={`cd-mega-group${g === group && !filter ? " cd-mega-group--on" : ""}`}
                    onClick={() => {
                      setGroup(g);
                      setFilter("");
                    }}
                  >
                    {g}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="cd-mega-main">
            <h2>{filter ? `Results for "${filter}"` : group}</h2>
            {shown.length === 0 && (
              <p className="cd-muted">
                {group === "Favorites" ? "Star a service to add it here." : group === "Recently visited" ? "No services visited yet." : "No services found."}
              </p>
            )}
            <ul className="cd-mega-list">
              {shown.map((s) => (
                <li key={s.name}>
                  <Star on={favorites.includes(s.name)} onClick={() => toggleFavorite(s.name)} label={s.shortName} />
                  <Link to={`/s/${s.name}`} onClick={() => { close(); setFilter(""); }}>
                    <span className="cd-mega-name">{s.shortName}</span>
                    <span className="cd-mega-full">{s.fullName !== s.shortName ? s.fullName : s.name}</span>
                  </Link>
                  {statusBadge(s)}
                </li>
              ))}
            </ul>
            <div className="cd-mega-foot">
              <Link to="/services" onClick={close}>View all {services.length} services</Link>
            </div>
          </div>
        </div>
      )}
    </TopMenu>
  );
}
