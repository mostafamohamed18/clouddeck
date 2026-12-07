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

## In progress — E2E verification of the hand-built services
Status of each service (all of them typecheck and build):
- E2E passing: S3, EC2/VPC, IAM, DynamoDB, Lambda (lambda.spec.ts), KMS (security.spec.ts).
- E2E written, failing, needs a fix and a rerun:
  - SNS: after "Create subscription" the topic's Subscriptions table shows 0. Check whether
    Subscribe succeeded (flashbar / backend.log) and whether ListSubscriptionsByTopic returns it;
    the table may need a reload after the modal closes, or the queue must be picked by ARN.
  - CloudWatch Logs: the stream page shows "Log events (0)" for events put via PutLogEvents.
    Check GetLogEvents with startFromHead/no limit and range "All time" (stream view defaults
    to range 0 = all time) against the emulator directly.
  - SSM: the parameter page's Value is empty right after create. Check GetParameter's response
    shape, and that the page waits for the load before rendering the value.
  - SQS, Secrets Manager: these failed only from memory thrashing (page hung or browser
    closed); earlier runs got through send/retrieve/edit. Just rerun them.
- E2E written, never run yet: platform.spec.ts (CloudFormation, ECR, ECS, Step Functions,
  EventBridge, Kinesis) and network-data.spec.ts (Route 53, RDS, API Gateway).
  Emulator behaviour was checked via the API: CFN stacks reach CREATE_COMPLETE, SFN executions
  succeed with Pass/Choice states and full history, RDS instances become available with an
  endpoint, ECS validates launch-type compatibility.

## Exact next steps
1. In frontend/: `export PATH=/mnt/data/cloud-console/.tools/node/bin:$PATH
   PLAYWRIGHT_BROWSERS_PATH=/mnt/data/cloud-console/.tools/ms-playwright`
2. Rerun one at a time: `npx playwright test e2e/messaging.spec.ts e2e/security.spec.ts
   --workers=1 -g "SQS:"` (then "SNS:", "Secrets Manager", "SSM Parameter", "CloudWatch Logs").
   Check `free -m` first; don't start if available memory is below ~600 MB.
3. Fix SNS / Logs / SSM per the notes above; rebuild (`npx tsc -b && npx vite build`).
4. Run platform.spec.ts and network-data.spec.ts the same way, one test at a time (-g name).
5. After each run, check for leftovers named `cd-e2e-*` (killed runs skip their cleanup) and
   delete only those, by exact name.
6. Commit "Phase 3: E2E fixes", then run the whole suite once with --workers=1.
7. Phase 4 (packaging, CI, docs), then Phase 5 (ask the user before installing the .deb).

## Later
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
- The host has ~5.4 GB usable RAM (2.3 GB is reserved as huge pages) and runs other services:
  run E2E with `--workers=1`, one spec at a time, or pages hang from memory thrashing.
- E2E: `CLOUDDECK_E2E_URL=http://127.0.0.1:3000 npx playwright test` (from frontend/).
