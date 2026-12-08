# CloudDeck

Open-source web console for AWS-compatible emulators: browse and manage the resources of a
local emulator from a browser. Generic pages for every service in the API models, plus
hand-built pages for 21 services (S3, EC2, IAM, DynamoDB, Lambda, SQS, SNS and more).

```sh
pipx install clouddeck-console
clouddeck serve --emulator-dir /path/to/emulator/home   # then open http://127.0.0.1:3000
```

No emulator yet? The project README explains how to install the AWS Emulator and run it as a
service: https://github.com/mostafamohamed18/clouddeck#before-you-start-an-emulator

Listens on 127.0.0.1 by default. For local and test emulators only; it never asks for AWS
account credentials. Full documentation is in the project's README.

Not affiliated with or endorsed by Amazon Web Services. Amazon Web Services and AWS are trademarks of Amazon.com, Inc.
