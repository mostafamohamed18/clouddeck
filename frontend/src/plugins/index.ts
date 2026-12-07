// Layer-2 plugin registry. A plugin replaces the generic pages of one service with
// hand-built ones; anything it does not handle falls back to the generic layer.
import type { ComponentType } from "react";

export interface ServicePlugin {
  service: string;
  /** Rendered for /s/<service>/* ; receive the remaining path via react-router. */
  Routes: ComponentType;
}

export const plugins: Record<string, ServicePlugin> = {};

export function registerPlugin(p: ServicePlugin) {
  plugins[p.service] = p;
}
