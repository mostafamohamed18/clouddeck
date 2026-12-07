import Box from "@cloudscape-design/components/box";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { RLink } from "../../components/RLink";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { Page, crumbs } from "../kit";
import { B, S, ec2, instances } from "./common";

const count = (p: Promise<unknown[]>) => p.then((x) => x.length).catch(() => null);

export default function Dashboard() {
  const { region } = useApp();
  const { data } = useLoader(async () => {
    const inst = await instances().catch(() => null);
    const [sg, kp, vol, eip, vpc, sub] = await Promise.all([
      count(ec2("DescribeSecurityGroups", {}, true).then((r) => r.SecurityGroups ?? [])),
      count(ec2("DescribeKeyPairs").then((r) => r.KeyPairs ?? [])),
      count(ec2("DescribeVolumes", {}, true).then((r) => r.Volumes ?? [])),
      count(ec2("DescribeAddresses").then((r) => r.Addresses ?? [])),
      count(ec2("DescribeVpcs", {}, true).then((r) => r.Vpcs ?? [])),
      count(ec2("DescribeSubnets", {}, true).then((r) => r.Subnets ?? [])),
    ]);
    return {
      "Instances (running)": [inst ? inst.filter((i) => i.State?.Name === "running").length : null, "instances"],
      "Instances (all states)": [inst?.length ?? null, "instances"],
      "Security groups": [sg, "security-groups"],
      "Key pairs": [kp, "key-pairs"],
      Volumes: [vol, "volumes"],
      "Elastic IPs": [eip, "elastic-ips"],
      VPCs: [vpc, "vpcs"],
      Subnets: [sub, "subnets"],
    } as Record<string, [number | null, string]>;
  }, []);
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Dashboard", href: B })}>
      <SpaceBetween size="l">
        <Header variant="h1" description={`Region ${region}`}>
          EC2 Dashboard
        </Header>
        <Container header={<Header variant="h2">Resources</Header>}>
          <ColumnLayout columns={4} variant="text-grid">
            {Object.entries(data ?? {}).map(([k, [n, href]]) => (
              <div key={k}>
                <Box variant="awsui-key-label">{k}</Box>
                <RLink to={`${B}/${href}`} data-testid={`count-${href}`}>
                  <Box variant="awsui-value-large" tagOverride="span">
                    {n ?? "-"}
                  </Box>
                </RLink>
              </div>
            ))}
          </ColumnLayout>
        </Container>
      </SpaceBetween>
    </Page>
  );
}
