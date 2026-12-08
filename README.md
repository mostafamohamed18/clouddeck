<p align="center">
  <img src="docs/images/logo.svg" alt="CloudDeck" width="520">
</p>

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

![CloudDeck console home: favorites, backend health and resource counts](docs/images/home-light.png)

<table>
  <tr>
    <td width="50%"><img src="docs/images/s3-dark.png" alt="S3 object browser in dark mode"><br><sub>S3 object browser (dark mode)</sub></td>
    <td width="50%"><img src="docs/images/lambda-light.png" alt="Lambda function with code editor"><br><sub>Lambda function with code editor and Test</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/dynamodb-dark.png" alt="DynamoDB item explorer in dark mode"><br><sub>DynamoDB item explorer (dark mode)</sub></td>
    <td width="50%"><img src="docs/images/stepfunctions-light.png" alt="Step Functions execution graph"><br><sub>Step Functions execution graph</sub></td>
  </tr>
</table>

<sub>Screenshots from a local AWS Emulator with demo data.</sub>

## Before you start: an emulator

CloudDeck is only the console; it needs an emulator to talk to. These steps install the
AWS Emulator, which CloudDeck detects automatically. Already running LocalStack, Moto or
another AWS-compatible endpoint? Skip to [Install](#install) and set `endpoint` in the config.

**1. Install it.** The emulator is published as a `.deb` for amd64 and arm64 (Debian,
Ubuntu):

```sh
curl -fsSLo aws-emulator.deb \
  "https://downloads.aws.com/aws-emulator/packages/aws-emulator/LTS/latest/aws-emulator_$(dpkg --print-architecture).deb"
sudo apt install ./aws-emulator.deb
aws-emulator --version
```

**2. Run it as a service.** The package installs only the program (`/usr/bin/aws-emulator`),
not a service. This runs it as its own system user; on start it listens on
`https://127.0.0.1:9297` and writes its keys, CA and an AWS CLI config to
`<home>/.aws/emulator/9297/`.

```sh
sudo useradd --system --create-home --home-dir /var/lib/aws-emulator \
  --shell /usr/sbin/nologin aws-emulator
sudo tee /etc/systemd/system/aws-emulator.service >/dev/null <<'EOF'
[Unit]
Description=AWS Emulator
After=network.target

[Service]
User=aws-emulator
Environment=HOME=/var/lib/aws-emulator
ExecStart=/usr/bin/aws-emulator --telemetry off
Restart=always

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now aws-emulator
sudo curl --cacert /var/lib/aws-emulator/.aws/emulator/9297/ca.pem \
  https://127.0.0.1:9297/__admin/health        # prints: ok
```

`aws-emulator --help` lists the options (`--port`, `--bind`, `--auth`, ...). Drop
`--telemetry off` if you want to send usage telemetry.

**3. Let CloudDeck read its keys.** The emulator makes its keys and CA readable only by its
own user, and deletes and rewrites them every time it starts, so permissions set by hand are
lost on the next restart. This drop-in grants the `clouddeck` user read access after every
start (needs the `acl` package: `sudo apt install acl`):

```sh
sudo setfacl -m u:clouddeck:x /var/lib/aws-emulator     # once, for the home folder
sudo mkdir -p /etc/systemd/system/aws-emulator.service.d
sudo tee /etc/systemd/system/aws-emulator.service.d/clouddeck.conf >/dev/null <<'EOF'
[Service]
ExecStartPost=-/bin/sh -c 'd=$$HOME/.aws/emulator/9297; for i in $$(seq 60); do [ -s "$$d/emulator_credentials" ] && [ -s "$$d/ca.pem" ] && break; sleep 1; done; setfacl -m u:clouddeck:x "$$d" && setfacl -m u:clouddeck:r "$$d/emulator_credentials" "$$d/ca.pem"'
EOF
sudo systemctl daemon-reload
sudo systemctl restart aws-emulator
```

Install CloudDeck first (next section) so the `clouddeck` user exists, or run this step
afterwards. Running CloudDeck from pip as the same user as the emulator? Skip this step. For the container image, use `u:10001` (its user id) instead of `u:clouddeck`.
Using another port? Change `9297` here. Then point CloudDeck at the folder:
`emulator_dir = "/var/lib/aws-emulator/.aws/emulator/9297"` in `/etc/clouddeck/config.toml`.

To use the AWS CLI against the emulator, point it at the generated files (as a user that can
read them):

```sh
export AWS_CONFIG_FILE=/var/lib/aws-emulator/.aws/emulator/9297/config
export AWS_SHARED_CREDENTIALS_FILE=/var/lib/aws-emulator/.aws/emulator/9297/emulator_credentials
aws s3 ls
```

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
(credentials file and `ca.pem`). The AWS Emulator rewrites those files, readable only by its
own user, each time it starts; the systemd drop-in in
[Before you start](#before-you-start-an-emulator) step 3 re-grants access after every start.
Alternatives: copy the CA and keys somewhere readable and set `ca_bundle`, `access_key_id` and
`secret_access_key` (redo it after each emulator restart, since the keys change), or, as a
last resort, run CloudDeck as the emulator's user with `systemctl edit clouddeck`
(`[Service]` `User=` and `ProtectHome=` lines).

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
