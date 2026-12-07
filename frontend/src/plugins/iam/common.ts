import { api } from "../../api";
import type { Service } from "../kit";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const B = "/s/iam";
export const S: Service = {
  name: "iam",
  short: "IAM",
  nav: [
    { text: "Dashboard", href: B },
    {
      section: "Access management",
      links: [
        { text: "User groups", href: `${B}/groups` },
        { text: "Users", href: `${B}/users` },
        { text: "Roles", href: `${B}/roles` },
        { text: "Policies", href: `${B}/policies` },
      ],
    },
  ],
};
export const iam = <T = any>(op: string, params: Record<string, unknown> = {}, paginate = false) => api.invoke<T>("iam", op, params, paginate ? { paginate: true, maxItems: 1000 } : {});
export const list = (op: string, key: string, params: Record<string, unknown> = {}): Promise<any[]> => iam(op, params, true).then((r) => r[key] ?? []);

/** IAM returns policy documents URL-encoded. */
export function policyText(doc: unknown): string {
  if (!doc) return "";
  if (typeof doc === "object") return JSON.stringify(doc, null, 2);
  let s = String(doc);
  try {
    if (/^%7B/i.test(s)) s = decodeURIComponent(s);
  } catch {
    /* keep */
  }
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
}
export function jsonError(s: string): string | null {
  try {
    const v = JSON.parse(s);
    if (!v || typeof v !== "object" || !("Statement" in v)) return 'A policy document needs a "Statement".';
    return null;
  } catch (e) {
    return `Not valid JSON: ${(e as Error).message}`;
  }
}
export const iamNameOk = (n: string, max = 64) => /^[\w+=,.@-]+$/.test(n) && n.length <= max;

export const TRUST_PRESETS: Record<string, string> = {
  "lambda.amazonaws.com": "Lambda",
  "ec2.amazonaws.com": "EC2",
  "ecs-tasks.amazonaws.com": "Elastic Container Service Task",
  "states.amazonaws.com": "Step Functions",
  "events.amazonaws.com": "EventBridge",
  "apigateway.amazonaws.com": "API Gateway",
};
export const trustFor = (service: string) =>
  JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: service }, Action: "sts:AssumeRole" }] }, null, 2);

/** Remove everything attached to a user so it can be deleted (as the console does). */
export async function deleteUserCascade(user: string) {
  const [keys, attached, inline, groups, mfa] = await Promise.all([
    list("ListAccessKeys", "AccessKeyMetadata", { UserName: user }).catch(() => []),
    list("ListAttachedUserPolicies", "AttachedPolicies", { UserName: user }).catch(() => []),
    list("ListUserPolicies", "PolicyNames", { UserName: user }).catch(() => []),
    list("ListGroupsForUser", "Groups", { UserName: user }).catch(() => []),
    list("ListMFADevices", "MFADevices", { UserName: user }).catch(() => []),
  ]);
  for (const k of keys) await iam("DeleteAccessKey", { UserName: user, AccessKeyId: k.AccessKeyId });
  for (const p of attached) await iam("DetachUserPolicy", { UserName: user, PolicyArn: p.PolicyArn });
  for (const p of inline) await iam("DeleteUserPolicy", { UserName: user, PolicyName: p });
  for (const g of groups) await iam("RemoveUserFromGroup", { UserName: user, GroupName: g.GroupName });
  for (const m of mfa) await iam("DeactivateMFADevice", { UserName: user, SerialNumber: m.SerialNumber });
  await iam("DeleteLoginProfile", { UserName: user }).catch(() => undefined);
  await iam("DeleteUser", { UserName: user });
}
export async function deleteRoleCascade(role: string) {
  const [attached, inline, profiles] = await Promise.all([
    list("ListAttachedRolePolicies", "AttachedPolicies", { RoleName: role }).catch(() => []),
    list("ListRolePolicies", "PolicyNames", { RoleName: role }).catch(() => []),
    list("ListInstanceProfilesForRole", "InstanceProfiles", { RoleName: role }).catch(() => []),
  ]);
  for (const p of attached) await iam("DetachRolePolicy", { RoleName: role, PolicyArn: p.PolicyArn });
  for (const p of inline) await iam("DeleteRolePolicy", { RoleName: role, PolicyName: p });
  for (const ip of profiles) await iam("RemoveRoleFromInstanceProfile", { RoleName: role, InstanceProfileName: ip.InstanceProfileName });
  await iam("DeleteRole", { RoleName: role });
}
export async function deleteGroupCascade(group: string) {
  const [g, attached, inline] = await Promise.all([
    iam("GetGroup", { GroupName: group }, true),
    list("ListAttachedGroupPolicies", "AttachedPolicies", { GroupName: group }).catch(() => []),
    list("ListGroupPolicies", "PolicyNames", { GroupName: group }).catch(() => []),
  ]);
  for (const u of g.Users ?? []) await iam("RemoveUserFromGroup", { GroupName: group, UserName: u.UserName });
  for (const p of attached) await iam("DetachGroupPolicy", { GroupName: group, PolicyArn: p.PolicyArn });
  for (const p of inline) await iam("DeleteGroupPolicy", { GroupName: group, PolicyName: p });
  await iam("DeleteGroup", { GroupName: group });
}
export async function deletePolicyCascade(arn: string) {
  const ents = await iam("ListEntitiesForPolicy", { PolicyArn: arn }, true);
  for (const u of ents.PolicyUsers ?? []) await iam("DetachUserPolicy", { UserName: u.UserName, PolicyArn: arn });
  for (const g of ents.PolicyGroups ?? []) await iam("DetachGroupPolicy", { GroupName: g.GroupName, PolicyArn: arn });
  for (const r of ents.PolicyRoles ?? []) await iam("DetachRolePolicy", { RoleName: r.RoleName, PolicyArn: arn });
  const vs = await list("ListPolicyVersions", "Versions", { PolicyArn: arn });
  for (const v of vs.filter((x: any) => !x.IsDefaultVersion)) await iam("DeletePolicyVersion", { PolicyArn: arn, VersionId: v.VersionId });
  await iam("DeletePolicy", { PolicyArn: arn });
}
