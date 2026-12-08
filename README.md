# CloudDeck

CloudDeck is an open-source web console for AWS-compatible emulators. Point it at a local
emulator and browse and manage its resources in a browser, with pages laid out the way
cloud consoles usually are: service menu, resource tables, detail tabs and create wizards.

- **Every service, generically.** Resource lists, details, create/edit forms (form or JSON)
  and an API Explorer are generated from the service API models, so any service the
  emulator speaks is usable.
- **21 hand-built services:** S3, EC2 and VPC, IAM, DynamoDB, Lambda, SQS, SNS, Secrets
  Manager, SSM Parameter Store, KMS, CloudWatch, CloudFormation, ECR, ECS, Step Functions,
  EventBridge, Kinesis, Route 53, RDS and API Gateway. Examples: an S3 object browser with
  drag-and-drop upload, a Lambda code editor with Test, a Step Functions graph colored by
  execution status, DynamoDB item explorer and PartiQL.
- **Safe by default:** listens on 127.0.0.1, checks the Host header, protects the API against
  cross-site requests, optional login and read-only mode.
- **Emulator-aware:** detects the AWS Emulator and reads its credentials and CA from its home
  directory. Other AWS-compatible endpoints (LocalStack, Moto, ...) can be configured.

CloudDeck is for local and test emulators. It does not sign in to AWS and never asks for AWS
account credentials.

## Install

Release downloads: a `.deb`, `.rpm` and `.apk` for amd64 and arm64, a Python wheel and a
container image. Every option runs the same server; pick whichever fits your system.

### Debian, Ubuntu, Fedora, RHEL, openSUSE, Alpine

```sh
sudo apt install ./clouddeck_<version>_amd64.deb      # Debian / Ubuntu
sudo dnf install ./clouddeck-<version>-1.x86_64.rpm   # Fedora / RHEL / openSUSE (zypper)
sudo apk add --allow-untrusted ./clouddeck_<version>_x86_64.apk   # Alpine (OpenRC)
```

The package needs Python 3.11 or newer from the distribution (Ubuntu 24.04+, Debian 12+, Fedora,
RHEL 9+, Alpine 3.19+) and installs everything else
from bundled wheels, offline, into `/opt/clouddeck/venv`. It creates a `clouddeck` system
user and a service, but does not start it. Then:

```sh
sudoedit /etc/clouddeck/config.toml   # endpoint, emulator_dir, host, allowed_hosts, auth
clouddeck doctor                      # checks the port, the endpoint, credentials and TLS
sudo systemctl enable --now clouddeck # OpenRC: rc-update add clouddeck default && rc-service clouddeck start
```

Open http://127.0.0.1:3000.

### Arch Linux

`packaging/arch/PKGBUILD` builds a package that uses Arch's own `python-*` libraries
(see `packaging/arch/README.md`).

### Container

```sh
cp .env.example .env        # set EMULATOR_DIR
docker compose up -d
```

`compose.yaml` uses host networking so the container reaches an emulator on the host's
loopback, and CloudDeck stays on 127.0.0.1. Plain Docker:

```sh
docker run -d -p 127.0.0.1:3000:3000 \
  -e CLOUDDECK_ENDPOINT=https://emulator.example:9297 \
  -v /path/to/emulator/home:/emulator:ro -e CLOUDDECK_EMULATOR_DIR=/emulator \
  ghcr.io/mostafamohamed18/clouddeck
```

### pip

On PyPI the package is `clouddeck-console` (the name `clouddeck` belongs to an unrelated
project); the command it installs is `clouddeck`.

```sh
pipx install clouddeck-console      # or: python3 -m pip install clouddeck-console
clouddeck serve --emulator-dir /path/to/emulator/home
```

### Any other Linux: install.sh

From a source checkout (with the UI built) or an unpacked wheelhouse:

```sh
sudo ./install.sh --emulator-dir /path/to/emulator/home --start
sudo ./install.sh --help        # --host, --port, --allowed-hosts, --endpoint, --user, --uninstall
```

It sets up `/opt/clouddeck/venv`, `/usr/bin/clouddeck`, `/etc/clouddeck/config.toml` (only if
missing) and a systemd or OpenRC service.

## Configuration

Settings come from, highest priority first: command-line flags, `CLOUDDECK_*` environment
variables (the services also read `/etc/clouddeck/clouddeck.env`), the config file
(`/etc/clouddeck/config.toml`, or `CLOUDDECK_CONFIG`), then defaults. The packaged
[`config.toml`](packaging/config.toml) documents every option.

| Setting | Variable | Flag | Default |
|---|---|---|---|
| Listen address | `CLOUDDECK_HOST` | `--host` | `127.0.0.1` |
| Port | `CLOUDDECK_PORT` | `--port` | `3000` |
| Allowed Host names | `CLOUDDECK_ALLOWED_HOSTS` | `--allowed-hosts` | loopback only |
| Read-only | `CLOUDDECK_READ_ONLY` | `--read-only` | off |
| Emulator endpoint | `CLOUDDECK_ENDPOINT` | `--endpoint` | `https://127.0.0.1:9297` |
| Emulator type | `CLOUDDECK_BACKEND_TYPE` | `--backend-type` | `auto` |
| Emulator home | `CLOUDDECK_EMULATOR_DIR` | `--emulator-dir` | none |
| CA bundle | `CLOUDDECK_CA_BUNDLE` | `--ca-bundle` | from emulator home |
| Access keys | `CLOUDDECK_ACCESS_KEY_ID`, `CLOUDDECK_SECRET_ACCESS_KEY` | | from emulator home |
| Region | `CLOUDDECK_REGION` | `--region` | `us-east-1` |
| Login | `CLOUDDECK_AUTH` (`user:bcrypt-hash`) | | off |
| State directory | `CLOUDDECK_STATE_DIR` | | `~/.local/state/clouddeck` |

Several endpoints can be defined as `[endpoints.<name>]` tables and switched in the top bar.

### Reaching it from other machines

Set `host = "0.0.0.0"`, list the names people will type in the browser in `allowed_hosts`
(for example `["myserver", "192.0.2.10"]`), and turn on the login:

```sh
clouddeck config hash-password      # paste the hash into [auth] password_hash, set enabled = true
```

Open the port in your firewall yourself if needed. Traffic is plain HTTP; use a TLS reverse
proxy or an SSH tunnel across untrusted networks.

### Emulator credentials

The service runs as the `clouddeck` user, which must be able to read the emulator home
(credentials file and `ca.pem`). If that directory belongs to another user, either grant read
access (`setfacl -R -m u:clouddeck:rX <dir>` plus `--x` on its parent directories), copy the
CA and keys somewhere readable and set `ca_bundle`, `access_key_id` and
`secret_access_key`, or, as a last resort, run the service as that user with
`systemctl edit clouddeck` (`[Service]` `User=` and `ProtectHome=` lines).

## Command line

```
clouddeck serve      run the server
clouddeck doctor     check configuration, port, endpoint, credentials and TLS
clouddeck config     print effective settings; `config hash-password` makes a login hash
clouddeck version
```

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). Release artifacts are built locally with
`scripts/build-packages.sh` (needs Node, Python and nfpm) and in CI by
`.github/workflows/release.yml`.

## License

Apache-2.0; see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
Security issues: see [SECURITY.md](SECURITY.md).

## Disclaimer

Not affiliated with or endorsed by Amazon Web Services. Amazon Web Services and AWS are trademarks of Amazon.com, Inc.
