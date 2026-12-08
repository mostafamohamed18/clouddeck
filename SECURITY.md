# Security policy

## Reporting a vulnerability

Please report security problems privately through the repository's
**Security → Report a vulnerability** form (GitHub private vulnerability reporting),
not in public issues. Include the version (`clouddeck version`), how CloudDeck is
deployed, and steps to reproduce. You should get a reply within a week.

## Supported versions

Security fixes go into the latest release.

## Deployment model

CloudDeck is a console for **local emulators**. It is not meant to manage real AWS
accounts and never asks for AWS account credentials.

- It listens on `127.0.0.1` by default. Listening on other interfaces is an explicit
  choice (`host` in the config); when you do, set `allowed_hosts` and enable the login
  (`[auth]`, password stored as a bcrypt hash).
- The Host header is checked against an allow-list (DNS-rebinding protection), and every
  API call needs a custom request header, which blocks cross-site request forgery.
- Anyone who can use the console can do anything the emulator credentials allow. Use
  `read_only = true` for view-only access.
- Traffic between the browser and CloudDeck is plain HTTP. For access over an untrusted
  network, put it behind a TLS reverse proxy or an SSH tunnel.
- The packaged service runs as an unprivileged `clouddeck` user with systemd hardening.
