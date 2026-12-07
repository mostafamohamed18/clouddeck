import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import Link, { type LinkProps } from "@cloudscape-design/components/link";

/** Cloudscape-styled link that navigates client-side. */
export function RLink({ to, children, ...rest }: { to: string; children: ReactNode } & Omit<LinkProps, "href" | "onFollow">) {
  const nav = useNavigate();
  return (
    <Link
      {...rest}
      href={to}
      onFollow={(e) => {
        e.preventDefault();
        nav(to);
      }}
    >
      {children}
    </Link>
  );
}
