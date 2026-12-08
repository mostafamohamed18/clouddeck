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

- Phase 3 / EC2+VPC: dashboard, instances (launch wizard, start/stop/reboot/terminate, console
  output), security groups (rule editor with presets), key pairs (create/import, .pem once),
  volumes (attach/detach), Elastic IPs, VPCs, subnets, internet/NAT gateways, route tables.
- Phase 3 / IAM: users (access keys, groups), groups, roles (trust presets), policies (versioned
  editor, max 5 versions), attach/detach + inline policies, cascading deletes.
- Phase 3 / DynamoDB: tables (on-demand/provisioned, GSIs), item explorer (scan/query, plain or
  typed JSON editor, key changes), TTL, PITR, PartiQL editor.
- Phase 3 / Lambda: create from runtime starter + new/existing role, code editor (files from the
  package, Deploy, upload .zip), Test (payload + logs), config (general, env vars, triggers,
  permissions), versions/aliases. Backend: generic {"$base64"} blob inputs; lambda code/zip plugin.
- Phase 3 / the rest: SQS (send/poll/delete, config, DLQ), SNS (topics, subscriptions, publish),
  Secrets Manager (key/value or plaintext, versions, scheduled/forced delete), SSM Parameter Store
  (tiers, SecureString, history), KMS (keys, aliases, enable/disable, rotation, encrypt/decrypt,
  scheduled deletion), CloudWatch (log groups/streams/events with filter, retention, alarms,
  metrics graph), CloudFormation (create/update with parameters, events, resources, outputs,
  template), ECR (repositories, images, push commands), ECS (clusters, services, tasks, task
  definitions as JSON), Step Functions (definition editor with live graph, executions with a
  colored graph + history), EventBridge (buses, rules with pattern/schedule, targets, send
  events), Kinesis (streams, put/get records), Route 53 (zones, record sets), RDS (databases,
  start/stop/reboot, snapshots, delete with final snapshot), API Gateway (REST APIs, resources,
  methods: mock/HTTP/Lambda proxy, deploy stages).

- Phase 3 verified: full E2E suite 33/33 green with --workers=1 (2.5 min) against the live
  emulator, plus 29 backend unit tests and ruff. No test leftovers in the emulator.
  Real bugs found and fixed by the runs: SNS/EventBridge -> SQS needs a queue policy (dialogs now
  add it), ECS awsvpc services/tasks need subnets + security groups (dialogs now ask), KMS blobs
  come back as text or base64, test IDs colliding with Tabs ids.

- Phase 4 files written (nothing built or published): Dockerfile + compose.yaml + .env.example,
  packaging/ (nfpm.yaml for deb/rpm/apk, config.toml template, clouddeck.env, systemd unit,
  OpenRC script, install/remove scripts, Arch PKGBUILD with sysusers/tmpfiles),
  scripts/build-packages.sh (local build: UI, wheel+sdist, offline wheelhouse per arch for
  CPython 3.11-3.14, nfpm packages, SHA256SUMS), scripts/gen_notices.py, install.sh,
  .github/workflows (ci: lint+shellcheck, unit 3.11-3.14, UI build, notices drift, docker
  smoke; e2e: self-hosted runner `clouddeck-e2e`; release: tag v* -> packages, draft GitHub
  release, PyPI trusted publishing, GHCR multi-arch, all behind the `release` environment),
  LICENSE, NOTICE, CHANGELOG, CONTRIBUTING, SECURITY, THIRD_PARTY_NOTICES, README (+ PyPI README).
  Checked: shell syntax, YAML parses, config template and install.sh-generated config load
  through clouddeck's own parser, ruff, 29 unit tests. Dependency change: plain `uvicorn`
  instead of `uvicorn[standard]` (fewer compiled wheels to bundle; extras were unused).

- Release 0.1.0 built locally (dist/, not committed): deb/rpm/apk for amd64+arm64, wheel, sdist.
  Install-tested in throwaway containers: Debian 12/13, Ubuntu 24.04, Fedora, Alpine (amd64);
  Ubuntu 22.04 (Python 3.10) is refused cleanly by the dependency. arm64 not run (no qemu).
  Fixes found by testing: nfpm doesn't expand ${ARCH} in paths; pip --platform needs every
  compatible tag (pydantic-core ships manylinux_2_17/musllinux_1_1); pydantic>=2 required
  (pip silently fell back to pydantic 1); minimum Python is now 3.11 (FastAPI dropped 3.10);
  postinstall picks a Python the bundled wheels support; rpm requires one (rich dependency).

- Phase 5 done (2026-12-08): .deb installed and enabled (clouddeck.service, user clouddeck).
  Local config only in /etc/clouddeck/config.toml (template kept as config.toml.dist).
  Emulator access via ACLs: u:clouddeck:x on /root and the emulator dir, u:clouddeck:r on
  emulator_credentials and ca.pem (no change to the emulator or its service). `clouddeck doctor`
  as the service user: all checks pass. Full E2E against the installed service: 33/33 (one
  earlier run had a one-off failure in "services menu filters and navigates"; 24 repeats and a
  full rerun passed). Dev server on :3000 stopped; its learned feature gaps copied over.

- Repo: private GitHub repo `clouddeck` on the user's account (created 2026-12-08), main pushed.
  CI green (lint + shellcheck, unit 3.11-3.14, UI build, notices, docker build + smoke).

- v0.1.0 released (2026-12-08): repo public; GitHub release published (9 assets);
  ghcr.io/mostafamohamed18/clouddeck:0.1.0 (amd64+arm64, public, verified anonymous pull + run).
  PyPI: clouddeck-console 0.1.0 published via trusted publishing (2026-12-09), verified
  `pip install clouddeck-console` + `clouddeck --help`. Name clouddeck is taken, and
  cloud-deck would be rejected as too similar to it.
- Login fixed before release: console is gated before render; /api/meta requires login.

## Next
0. Done 2026-12-09 (user OK): this host has /etc/systemd/system/aws-emulator.service.d/clouddeck.conf,
   which re-grants clouddeck read access to the emulator keys after each emulator start (the emulator
   rewrites them 0600 on every start). Loaded with daemon-reload; emulator not restarted.
   README has a logo (docs/images/logo.svg) and screenshots from a throwaway demo emulator.
1. After the host reinstall: revoke the GitHub token used here (broad scopes), log in again;
   rebuild .tools/.venv from scratch and re-run the tests.
2. E2E in CI: self-hosted runner labelled `clouddeck-e2e` + repo variables (see e2e.yml).
   The installed service now requires login, so E2E against it needs a login step.
3. arm64 packages are built but not run on real hardware.

## Ideas (need user OK)
- DryRun probe of every EC2 option to find unsupported options up front (thousands of write calls
  with DryRun=true against the live emulator; skipped without consent).

## Notes for resuming
- Node is project-local: `export PATH=$PWD/.tools/node/bin:$PATH` (apt install was blocked).
- Playwright browsers: `PLAYWRIGHT_BROWSERS_PATH=$PWD/.tools/ms-playwright`.
- Vite dev mode is too slow on this host (CPU contention); serve the built frontend:
  `cd frontend && npx vite build` then `clouddeck serve` (host/port/allowed hosts via env).
- Run E2E with `--workers=1`; check `free -m` first (earlier failures were memory thrashing).
- E2E: `CLOUDDECK_E2E_URL=http://127.0.0.1:3000 npx playwright test` (from frontend/).
