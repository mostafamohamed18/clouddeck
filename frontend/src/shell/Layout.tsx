import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import AppLayout, { type AppLayoutProps } from "@cloudscape-design/components/app-layout";
import BreadcrumbGroup from "@cloudscape-design/components/breadcrumb-group";
import Flashbar from "@cloudscape-design/components/flashbar";
import { useApp } from "../state";

export interface Crumb {
  text: string;
  href: string;
}

export function PageLayout({
  breadcrumbs,
  navigation,
  children,
  splitPanel,
  splitPanelOpen,
  onSplitPanelToggle,
  contentType = "default",
  toolsHide = true,
}: {
  breadcrumbs: Crumb[];
  navigation?: ReactNode;
  children: ReactNode;
  splitPanel?: ReactNode;
  splitPanelOpen?: boolean;
  onSplitPanelToggle?: (open: boolean) => void;
  contentType?: AppLayoutProps.ContentType;
  toolsHide?: boolean;
}) {
  const nav = useNavigate();
  const { flashes } = useApp();
  return (
    <AppLayout
      headerSelector="#cd-header"
      footerSelector="#cd-footer"
      contentType={contentType}
      navigationHide={!navigation}
      navigation={navigation}
      toolsHide={toolsHide}
      stickyNotifications
      notifications={flashes.length ? <Flashbar items={flashes} stackItems={flashes.length > 2} /> : undefined}
      breadcrumbs={
        <BreadcrumbGroup
          items={breadcrumbs}
          ariaLabel="Breadcrumbs"
          onFollow={(e) => {
            e.preventDefault();
            nav(e.detail.href);
          }}
        />
      }
      splitPanel={splitPanel}
      splitPanelOpen={splitPanelOpen}
      onSplitPanelToggle={(e) => onSplitPanelToggle?.(e.detail.open)}
      content={children}
      ariaLabels={{ navigation: "Service navigation", navigationClose: "Close navigation", navigationToggle: "Open navigation" }}
    />
  );
}

export function useFollow() {
  const nav = useNavigate();
  return (e: CustomEvent<{ href: string; external?: boolean }>) => {
    if (e.detail.external) return;
    e.preventDefault();
    nav(e.detail.href);
  };
}
