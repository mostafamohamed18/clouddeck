# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - unreleased

First release.

### Added
- Web console for AWS-compatible emulators: Console Home, services menu with favorites and
  recents, global search, endpoint switcher with health status, region selector, dark mode.
- Generic layer for every service in the emulator's API models: resource lists, details,
  create/edit forms (form or JSON) with example values, safe deletes and an API Explorer.
  Options the emulator does not support are learned and marked.
- Hand-built pages for 21 services: S3, EC2 and VPC, IAM, DynamoDB, Lambda, SQS, SNS,
  Secrets Manager, SSM Parameter Store, KMS, CloudWatch (logs, alarms, metrics),
  CloudFormation, ECR, ECS, Step Functions, EventBridge, Kinesis, Route 53, RDS and
  API Gateway.
- Works with the AWS Emulator (credentials and CA detected from its home directory); other
  AWS-compatible endpoints (LocalStack, Moto, ...) can be configured but are less tested.
- Safe defaults: listens on 127.0.0.1, Host header allow-list, CSRF header on API calls,
  optional bcrypt-protected login, read-only mode.
- `clouddeck serve | doctor | version | config` command line.
- Packages: .deb, .rpm, .apk (systemd or OpenRC), Arch PKGBUILD, a container image for
  amd64 and arm64, a Python wheel, and a generic `install.sh`. Requires Python 3.11+.
  Install-tested on Debian 12 and 13, Ubuntu 24.04, Fedora and Alpine (amd64).
