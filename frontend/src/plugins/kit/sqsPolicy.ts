import { api } from "../../api";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Let an AWS service (SNS topic, EventBridge rule, ...) send to an SQS queue by appending one
 * statement to the queue's access policy. Existing statements are kept; a statement with the
 * same Sid is replaced, so running it twice is harmless.
 */
export async function allowQueueSend(queueArn: string, service: string, sourceArn: string) {
  const parts = queueArn.split(":");
  const QueueName = parts[5];
  const QueueOwnerAWSAccountId = parts[4];
  const { QueueUrl } = await api.invoke<any>("sqs", "GetQueueUrl", { QueueName, QueueOwnerAWSAccountId });
  const cur = (await api.invoke<any>("sqs", "GetQueueAttributes", { QueueUrl, AttributeNames: ["Policy"] })).Attributes?.Policy;
  const policy = cur ? JSON.parse(cur) : { Version: "2012-10-17", Statement: [] };
  const statements: any[] = Array.isArray(policy.Statement) ? policy.Statement : policy.Statement ? [policy.Statement] : [];
  const Sid = `clouddeck-${service.split(".")[0]}-${sourceArn.split(/[:/]/).pop()}`.replace(/[^A-Za-z0-9-]/g, "-").slice(0, 100);
  const stmt = { Sid, Effect: "Allow", Principal: { Service: service }, Action: "sqs:SendMessage", Resource: queueArn, Condition: { ArnEquals: { "aws:SourceArn": sourceArn } } };
  policy.Statement = [...statements.filter((s) => s.Sid !== Sid), stmt];
  await api.invoke("sqs", "SetQueueAttributes", { QueueUrl, Attributes: { Policy: JSON.stringify(policy) } });
}
