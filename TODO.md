# CloudDeck — TODO

## Done
- Phase 0: discovery
  - Emulator exposes only `/__admin/health`; no coverage/fidelity list ships with it.
  - Unsupported ops answer `501 NotImplemented` ("scaffolded but not implemented").
  - Input validation runs *before* the 501 check → empty-input probes are inconclusive;
    the generator sends schema-valid placeholder input instead.
  - `scripts/gen_registry.py` → `backend/clouddeck/data/services.json` (read-only probe).
  - `scripts/categories.json` console category mapping.

## In progress
- Phase 0 CHECKPOINT — waiting for user OK.

## Next
- Phase 1/2: backend skeleton (config, clients, generic API) + frontend shell + generic layer.
- Blocker to resolve with user: Node.js/npm not installed (needed for React/Vite build).
- LocalStack container is not currently running (port 4566 closed) — only matters for
  multi-backend testing.
