/** Layered SVG graph of an Amazon States Language definition (top-level states). */
/* eslint-disable @typescript-eslint/no-explicit-any */

export type NodeStatus = "succeeded" | "failed" | "running" | "caught" | undefined;
interface Edge {
  from: string;
  to: string;
  kind: "next" | "choice" | "default" | "catch";
}

export function edgesOf(def: any): Edge[] {
  const out: Edge[] = [];
  for (const [name, s] of Object.entries<any>(def?.States ?? {})) {
    if (s.Next) out.push({ from: name, to: s.Next, kind: "next" });
    for (const c of s.Choices ?? []) if (c.Next) out.push({ from: name, to: c.Next, kind: "choice" });
    if (s.Default) out.push({ from: name, to: s.Default, kind: "default" });
    for (const c of s.Catch ?? []) if (c.Next) out.push({ from: name, to: c.Next, kind: "catch" });
  }
  return out;
}

/** Assign each state a layer by longest path from StartAt (cycles are cut by visit order). */
function layers(def: any, edges: Edge[]): string[][] {
  const names = Object.keys(def?.States ?? {});
  const depth: Record<string, number> = {};
  const start = def?.StartAt;
  if (start && names.includes(start)) {
    depth[start] = 0;
    const order: string[] = [start];
    const seen = new Set([start]);
    for (let i = 0; i < order.length; i++) {
      for (const e of edges.filter((x) => x.from === order[i])) {
        if (!names.includes(e.to)) continue;
        if (!seen.has(e.to)) {
          seen.add(e.to);
          order.push(e.to);
          depth[e.to] = depth[order[i]] + 1;
        } else if (depth[e.to] <= depth[order[i]] && order.indexOf(e.to) > i) {
          depth[e.to] = depth[order[i]] + 1; // forward edge: push the target below
        }
      }
    }
  }
  let max = Math.max(0, ...Object.values(depth));
  for (const n of names) if (depth[n] === undefined) depth[n] = ++max; // unreachable states
  const rows: string[][] = [];
  for (const n of names) (rows[depth[n]] ??= []).push(n);
  return rows.filter(Boolean);
}

const W = 170;
const H = 44;
const GX = 36;
const GY = 56;
const COLORS: Record<string, [string, string]> = {
  succeeded: ["#e9f7e9", "#2e7d32"],
  failed: ["#fdecea", "#c62828"],
  caught: ["#fff4e5", "#b26a00"],
  running: ["#e8f1fd", "#1565c0"],
};

export function StateGraph({ definition, status = {}, onSelect, selected }: { definition: any; status?: Record<string, NodeStatus>; onSelect?: (s: string) => void; selected?: string }) {
  const edges = edgesOf(definition);
  const rows = layers(definition, edges);
  const width = Math.max(...rows.map((r) => r.length), 1) * (W + GX) + GX;
  const pos: Record<string, { x: number; y: number }> = {};
  const top = 60;
  rows.forEach((r, i) => {
    const rw = r.length * (W + GX) - GX;
    r.forEach((n, j) => (pos[n] = { x: (width - rw) / 2 + j * (W + GX), y: top + i * (H + GY) }));
  });
  const height = top + rows.length * (H + GY) + 40;
  const ends = Object.entries<any>(definition?.States ?? {}).filter(([, s]) => s.End || s.Type === "Succeed" || s.Type === "Fail").map(([n]) => n);
  const startPos = definition?.StartAt && pos[definition.StartAt];
  const endY = height - 30;
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ maxHeight: 640, fontFamily: "inherit" }} role="img" aria-label="State machine graph" data-testid="state-graph">
      <defs>
        <marker id="cd-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#7d8998" />
        </marker>
      </defs>
      <circle cx={width / 2} cy={22} r={12} fill="#7d8998" />
      <text x={width / 2} y={26} textAnchor="middle" fontSize="9" fill="#fff">Start</text>
      {startPos && <line x1={width / 2} y1={34} x2={startPos.x + W / 2} y2={startPos.y} stroke="#7d8998" markerEnd="url(#cd-arrow)" />}
      {edges.map((e, i) => {
        const a = pos[e.from];
        const b = pos[e.to];
        if (!a || !b) return null;
        const x1 = a.x + W / 2;
        const y1 = a.y + H;
        const x2 = b.x + W / 2;
        const back = b.y <= a.y;
        const y2 = back ? b.y + H / 2 : b.y;
        const d = back ? `M${a.x + W},${a.y + H / 2} C${a.x + W + 60},${a.y + H / 2} ${b.x + W + 60},${y2} ${b.x + W},${y2}` : `M${x1},${y1} C${x1},${y1 + GY / 2} ${x2},${y2 - GY / 2} ${x2},${y2}`;
        return <path key={i} d={d} fill="none" stroke={e.kind === "catch" ? "#c62828" : "#7d8998"} strokeDasharray={e.kind === "catch" || e.kind === "default" ? "4 3" : undefined} markerEnd="url(#cd-arrow)" />;
      })}
      {ends.map((n) => pos[n] && <line key={`end-${n}`} x1={pos[n].x + W / 2} y1={pos[n].y + H} x2={width / 2} y2={endY - 12} stroke="#7d8998" markerEnd="url(#cd-arrow)" opacity={0.6} />)}
      <circle cx={width / 2} cy={endY} r={12} fill="#7d8998" />
      <text x={width / 2} y={endY + 4} textAnchor="middle" fontSize="9" fill="#fff">End</text>
      {Object.entries(pos).map(([n, p]) => {
        const s = definition.States[n];
        const st = status[n];
        const [fill, stroke] = st ? COLORS[st] : ["#ffffff", "#7d8998"];
        return (
          <g key={n} transform={`translate(${p.x},${p.y})`} onClick={() => onSelect?.(n)} style={{ cursor: onSelect ? "pointer" : undefined }} data-testid={`state-${n}`} data-status={st ?? ""}>
            <rect width={W} height={H} rx={s.Type === "Choice" ? 22 : 6} fill={fill} stroke={selected === n ? "#0972d3" : stroke} strokeWidth={selected === n ? 3 : 1.5} />
            <text x={W / 2} y={18} textAnchor="middle" fontSize="12" fontWeight="600" fill="#16191f">{n.length > 22 ? `${n.slice(0, 21)}…` : n}</text>
            <text x={W / 2} y={33} textAnchor="middle" fontSize="10" fill="#5f6b7a">{s.Type}{s.Resource ? `: ${String(s.Resource).split(":").slice(-1)[0]}` : ""}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Per-state status from an execution history. */
export function statusFromHistory(events: any[]): Record<string, NodeStatus> {
  const st: Record<string, NodeStatus> = {};
  const byId: Record<number, string> = {};
  let lastEntered: string | undefined;
  for (const e of events) {
    const entered = e.stateEnteredEventDetails?.name;
    if (entered) {
      st[entered] = "running";
      byId[e.id] = entered;
      lastEntered = entered;
    }
    const exited = e.stateExitedEventDetails?.name;
    if (exited) st[exited] = st[exited] === "caught" ? "caught" : "succeeded";
    if (/Failed$|TimedOut$|Aborted$/.test(e.type) && lastEntered && e.type !== "ExecutionFailed") st[lastEntered] = "caught";
    if (e.type === "ExecutionFailed" || e.type === "ExecutionTimedOut" || e.type === "ExecutionAborted") {
      if (lastEntered) st[lastEntered] = "failed";
    }
  }
  return st;
}
