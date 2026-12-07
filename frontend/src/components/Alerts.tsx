import Alert from "@cloudscape-design/components/alert";
import Button from "@cloudscape-design/components/button";
import { ApiError } from "../api";

export function NotSupported({ what, error }: { what?: string; error?: unknown }) {
  const e = error instanceof ApiError ? error : null;
  if (e?.partial) {
    return (
      <Alert type="info" header="Option not supported by this emulator" data-testid="not-supported">
        {what ?? "This operation"} works, but the emulator does not implement one of the options you set (HTTP 501).
        Remove that option and try again.
        <br />
        Emulator says: <i>{e.upstreamMessage}</i>
      </Alert>
    );
  }
  return (
    <Alert type="info" header="Not supported by this emulator" data-testid="not-supported">
      {what ? `${what} is` : "This operation is"} not implemented by the connected emulator (HTTP 501). Other features of
      this service may still work.
      {e?.upstreamMessage ? (
        <>
          <br />
          Emulator says: <i>{e.upstreamMessage}</i>
        </>
      ) : null}
    </Alert>
  );
}

export function ErrorAlert({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (error instanceof ApiError && error.notSupported) return <NotSupported error={error} />;
  const e = error as { code?: string; message?: string; unreachable?: boolean };
  return (
    <Alert
      type="error"
      header={e.unreachable ? "Emulator unreachable" : (e.code ?? "Error")}
      action={onRetry ? <Button onClick={onRetry}>Retry</Button> : undefined}
    >
      {e.message ?? String(error)}
    </Alert>
  );
}

export function isNotSupported(e: unknown): boolean {
  return e instanceof ApiError && e.notSupported;
}
