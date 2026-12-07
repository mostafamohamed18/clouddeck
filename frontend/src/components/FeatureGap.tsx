import type { FeatureGap } from "../api";
import { useApp } from "../state";

function emulatorLabel(meta: ReturnType<typeof useApp>["meta"], endpoint: string) {
  const ep = meta?.endpoints.find((e) => e.name === endpoint);
  const v = meta?.registry?.emulatorVersion;
  return `${ep?.type && ep.type !== "auto" ? ep.type : "this emulator"}${v ? ` ${v}` : ""}`;
}

/** Purple note: this option is confirmed not to work on the connected emulator. */
export function GapNote({ gap, doc }: { gap: FeatureGap; doc?: string }) {
  const { meta, endpoint } = useApp();
  return (
    <div className="cd-gap" data-testid="feature-gap" role="note">
      <strong>Won't work on {emulatorLabel(meta, endpoint)}.</strong> The emulator answered: <i>{gap.message}</i>
      {doc ? (
        <>
          <br />
          What this option does: {doc}
        </>
      ) : null}
    </div>
  );
}

/** Gaps that couldn't be tied to a single field, listed at the top of a form. */
export function GapList({ gaps }: { gaps: FeatureGap[] }) {
  const { meta, endpoint } = useApp();
  if (!gaps.length) return null;
  return (
    <div className="cd-gap" data-testid="feature-gap-list" role="note">
      <strong>Options of this operation that won't work on {emulatorLabel(meta, endpoint)}:</strong>
      <ul>
        {gaps.map((g) => (
          <li key={g.feature}>
            {g.feature} — <i>{g.message}</i>
          </li>
        ))}
      </ul>
    </div>
  );
}
