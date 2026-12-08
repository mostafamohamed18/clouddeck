# Contributing to CloudDeck

Thanks for helping. Bug reports, fixes and new service pages are all welcome.

## Ground rules

- CloudDeck has its own name and logo. Do not add the AWS logo or name to the product, and
  do not build anything that looks like a real AWS sign-in page or asks for real AWS account
  credentials. The look is inspired by the AWS console, not a copy of it.
- Nothing environment-specific in source: no hostnames, IPs, ports, or paths from your
  machine. Those belong in configuration (`/etc/clouddeck/config.toml`, `CLOUDDECK_*`).
- Safe by default: new features must not widen what is exposed without the user opting in.

## Development setup

Requirements: Python 3.11+, Node.js 20+ and an emulator to talk to.

```sh
python3 -m venv .venv && .venv/bin/pip install -e "backend[dev]"
cd frontend && npm ci
```

Run the backend and the Vite dev server (the dev server proxies `/api` to the backend):

```sh
CLOUDDECK_PORT=3001 .venv/bin/clouddeck serve --endpoint https://127.0.0.1:9297 --emulator-dir /path/to/emulator/home
cd frontend && npm run dev
```

Or build the UI and let the backend serve it: `cd frontend && npm run build`, then
`clouddeck serve`.

## Tests

```sh
.venv/bin/ruff check . && .venv/bin/ruff format --check .
(cd backend && ../.venv/bin/pytest -q)
(cd frontend && npm run typecheck)
```

End-to-end tests drive a real browser against a running CloudDeck connected to an emulator.
They create resources named `cd-e2e-*` and remove them when they finish:

```sh
cd frontend && npx playwright install chromium
CLOUDDECK_E2E_URL=http://127.0.0.1:3000 npx playwright test --workers=1
```

## Adding a service page

Service pages are plugins under `frontend/src/plugins/<service>/` that call
`registerPlugin({ service, Routes })`; anything a plugin does not handle falls back to the
generic pages. Build them from the kit in `frontend/src/plugins/kit` (`ListPage`, `FormPage`, `KV`,
`Section`, `useRunner`, ...), import the plugin in `plugins/all.ts`, and add an E2E spec.
Backend helpers that the browser cannot do through the generic invoke API go in
`backend/clouddeck/plugins/`.

## Pull requests

- One topic per pull request, with tests for behavior changes.
- Run lint, unit tests and the typecheck before pushing; CI runs them too.
- Add a line under `[Unreleased]` in `CHANGELOG.md` for user-visible changes.
- If you change dependencies, regenerate `THIRD_PARTY_NOTICES.md` with
  `python scripts/gen_notices.py > THIRD_PARTY_NOTICES.md`.

By contributing you agree that your contribution is licensed under Apache-2.0.
