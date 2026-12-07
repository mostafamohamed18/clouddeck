import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { formatValue, isStatusField, statusKind } from "../util";

export function Cell({ field, value }: { field: string; value: unknown }) {
  if (typeof value === "string" && isStatusField(field)) {
    return <StatusIndicator type={statusKind(value)}>{value}</StatusIndicator>;
  }
  if (value && typeof value === "object" && !Array.isArray(value) && "Name" in (value as object) && isStatusField(field)) {
    const n = String((value as { Name: unknown }).Name);
    return <StatusIndicator type={statusKind(n)}>{n}</StatusIndicator>;
  }
  return <>{formatValue(value)}</>;
}
