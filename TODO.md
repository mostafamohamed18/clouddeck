# CloudDeck — TODO

## Done
- Phase 0: discovery (`scripts/gen_registry.py` → `backend/clouddeck/data/services.json`; read-only probe).
- Phase 2: shell + generic layer
  - Backend: config precedence, endpoint manager (AWS Emulator creds/CA auto-detect + reload),
    registry (resource types derived from botocore models, safe delete mapping, update ops,
    get defaults), generic invoke/paginate, 501 → NotSupported, read-only, allowed hosts,
    CSRF header, optional bcrypt login, search, home counts, CLI serve/doctor/version/config.
  - Frontend: top bar (logo, Services mega-menu w/ favorites + recents, global search, endpoint
    switcher w/ health, region selector, account menu, dark mode), favorites strip, footer
    disclaimer, Console Home, All services, service overview, resource list (property filter,
    pagination, preferences, refresh, actions, split panel, type-to-confirm delete), detail
    (Details/Tags/JSON), generated create/edit forms (Form ↔ JSON), API Explorer, login page.
  - Tests: 17 backend unit tests; 8 Playwright E2E tests against the live emulator.

- Forms: "Fill example values" on every generated form (curated data/examples.json + existing
  resources + name rules); errors shown next to submit, in the sticky flashbar, scrolled into view;
  options the emulator answered 501 for are learned (state dir feature-gaps.json) and marked purple.

- Phase 3 / S3: bucket list (create with versioning+tags, empty, delete), object browser
  (folders, breadcrumbs, upload files/folders incl. drag-and-drop, create folder, download,
  copy S3 URI, recursive delete), Properties (versioning, default encryption, tags),
  Permissions (Block Public Access, bucket policy), object page (overview, metadata, tags).
  Backend plugin: /api/plugins/s3/{upload,download,delete-prefix}; Backend.run() retry helper.

## In progress
- Phase 2 CHECKPOINT — user testing at http://<host>:3000.

## Next
- Phase 3: Layer-2 plugins: S3, EC2/VPC, IAM, DynamoDB, Lambda → checkpoint → the rest.
- Phase 4: packaging (Docker, nfpm deb/rpm/apk, PKGBUILD, wheel, install.sh), CI, docs.
- Phase 5: install from .deb on this host.

## Ideas (need user OK)
- DryRun probe of every EC2 option to find unsupported options up front (thousands of write calls
  with DryRun=true against the live emulator; skipped without consent).

## Notes for resuming
- Node is project-local: `export PATH=$PWD/.tools/node/bin:$PATH` (apt install was blocked).
- Playwright browsers: `PLAYWRIGHT_BROWSERS_PATH=$PWD/.tools/ms-playwright`.
- Vite dev mode is too slow on this host (CPU contention); serve the built frontend:
  `cd frontend && npx vite build` then `clouddeck serve` (host/port/allowed hosts via env).
- E2E: `CLOUDDECK_E2E_URL=http://127.0.0.1:3000 npx playwright test` (from frontend/).
