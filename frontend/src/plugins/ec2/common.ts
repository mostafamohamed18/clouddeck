import { api } from "../../api";
import type { Service } from "../kit";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const B = "/s/ec2";
export const S: Service = {
  name: "ec2",
  short: "EC2",
  nav: [
    { text: "EC2 Dashboard", href: B },
    { section: "Instances", links: [{ text: "Instances", href: `${B}/instances` }] },
    { section: "Elastic Block Store", links: [{ text: "Volumes", href: `${B}/volumes` }] },
    {
      section: "Network & Security",
      links: [
        { text: "Security Groups", href: `${B}/security-groups` },
        { text: "Elastic IPs", href: `${B}/elastic-ips` },
        { text: "Key Pairs", href: `${B}/key-pairs` },
      ],
    },
    {
      section: "Virtual private cloud",
      links: [
        { text: "Your VPCs", href: `${B}/vpcs` },
        { text: "Subnets", href: `${B}/subnets` },
        { text: "Route tables", href: `${B}/route-tables` },
        { text: "Internet gateways", href: `${B}/internet-gateways` },
        { text: "NAT gateways", href: `${B}/nat-gateways` },
      ],
    },
  ],
};

export const ec2 = <T = any>(op: string, params: Record<string, unknown> = {}, paginate = false) => api.invoke<T>("ec2", op, params, paginate ? { paginate: true, maxItems: 1000 } : {});

export function nameTag(o: any): string {
  return (o?.Tags ?? []).find((t: any) => t.Key === "Name")?.Value ?? "";
}
export const withName = (id: string, o: any) => (nameTag(o) ? `${nameTag(o)} (${id})` : id);
export const nameSpec = (type: string, name: string) => (name ? [{ ResourceType: type, Tags: [{ Key: "Name", Value: name }] }] : undefined);

export async function instances(): Promise<any[]> {
  const r = await ec2("DescribeInstances", {}, true);
  return (r.Reservations ?? []).flatMap((x: any) => x.Instances ?? []);
}
export const vpcs = (): Promise<any[]> => ec2("DescribeVpcs", {}, true).then((r) => r.Vpcs ?? []);
export const subnets = (): Promise<any[]> => ec2("DescribeSubnets", {}, true).then((r) => r.Subnets ?? []);
export const securityGroups = (): Promise<any[]> => ec2("DescribeSecurityGroups", {}, true).then((r) => r.SecurityGroups ?? []);
export const keyPairs = (): Promise<any[]> => ec2("DescribeKeyPairs").then((r) => r.KeyPairs ?? []);

/** Download text as a file (e.g. a new key pair's private key). */
export function saveText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/x-pem-file" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
