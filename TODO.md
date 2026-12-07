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

## On hold (user instruction, host was compromised)
- Do NOT build release packages, install the .deb, create a repo or push anything until the
  user confirms the system has been reinstalled.

## Next
1. Phase 4 files only (no building, no publishing): Dockerfile (multi-arch), compose, nfpm
   config (deb/rpm/apk), Arch PKGBUILD, systemd + OpenRC units, /etc/clouddeck config template,
   install.sh, GitHub Actions (lint, unit, E2E, release), LICENSE (Apache-2.0), CHANGELOG,
   CONTRIBUTING, SECURITY, THIRD_PARTY_NOTICES, README with the disclaimer.
2. After the reinstall is confirmed: build artifacts locally, then Phase 5 (.deb install;
   ask first).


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
