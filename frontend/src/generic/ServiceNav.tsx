import { useLocation } from "react-router-dom";
import SideNavigation, { type SideNavigationProps } from "@cloudscape-design/components/side-navigation";
import type { ServiceDetail } from "../api";
import { useFollow } from "../shell/Layout";

/** Left nav for any service: top-level resource types, nested ones, API explorer.
 *  Plugins pass `extra` sections to put their hand-built pages first. */
export function ServiceNav({ svc, extra = [] }: { svc: ServiceDetail; extra?: SideNavigationProps.Item[] }) {
  const loc = useLocation();
  const follow = useFollow();
  const base = `/s/${svc.name}`;
  const top = svc.resources.filter((r) => r.listRequires.length === 0);
  const nested = svc.resources.filter((r) => r.listRequires.length > 0);
  const link = (r: { id: string; label: string }): SideNavigationProps.Item => ({
    type: "link",
    text: r.label,
    href: `${base}/r/${r.id}`,
  });
  const items: SideNavigationProps.Item[] = [
    ...extra,
    ...(extra.length ? [{ type: "divider" } as const] : []),
    ...(top.length
      ? [
          (extra.length
            ? { type: "section", text: "All resource types", defaultExpanded: false, items: top.map(link) }
            : { type: "section-group", title: "Resources", items: top.map(link) }) as SideNavigationProps.Item,
        ]
      : []),
    ...(nested.length
      ? [{ type: "section", text: `Nested resources (${nested.length})`, defaultExpanded: false, items: nested.map(link) } as SideNavigationProps.Item]
      : []),
    { type: "divider" },
    { type: "link", text: "API Explorer", href: `${base}/explorer` },
  ];
  // highlight the deepest matching href
  const path = loc.pathname;
  const active = path.startsWith(`${base}/r/`) ? path.split("/").slice(0, 5).join("/") : path;
  return (
    <SideNavigation
      header={{ text: svc.shortName, href: base }}
      activeHref={active}
      items={items}
      onFollow={follow}
    />
  );
}
