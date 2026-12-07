import { Navigate, Route, Routes } from "react-router-dom";
import { GenericServiceRoutes } from "../../App";
import { registerPlugin } from "../index";
import { RedirectItem } from "../kit/routes";
import Dashboard from "./Dashboard";
import { InstanceDetail, InstanceList, LaunchInstance } from "./Instances";
import { CreateKeyPair, KeyPairList } from "./KeyPairs";
import { CreateSecurityGroup, SecurityGroupDetail, SecurityGroupList } from "./SecurityGroups";
import { CreateVolume, ElasticIpList, VolumeList } from "./Storage";
import { CreateNatGateway, CreateSubnet, CreateVpc, InternetGatewayList, NatGatewayList, RouteTableDetail, RouteTableList, SubnetList, VpcDetail, VpcList } from "./Vpc";
import { B } from "./common";

function Ec2Routes() {
  return (
    <Routes>
      <Route index element={<Dashboard />} />
      <Route path="instances" element={<InstanceList />} />
      <Route path="instances/launch" element={<LaunchInstance />} />
      <Route path="instances/:id" element={<InstanceDetail />} />
      <Route path="security-groups" element={<SecurityGroupList />} />
      <Route path="security-groups/create" element={<CreateSecurityGroup />} />
      <Route path="security-groups/:id" element={<SecurityGroupDetail />} />
      <Route path="key-pairs" element={<KeyPairList />} />
      <Route path="key-pairs/create" element={<CreateKeyPair />} />
      <Route path="volumes" element={<VolumeList />} />
      <Route path="volumes/create" element={<CreateVolume />} />
      <Route path="elastic-ips" element={<ElasticIpList />} />
      <Route path="vpcs" element={<VpcList />} />
      <Route path="vpcs/create" element={<CreateVpc />} />
      <Route path="vpcs/:id" element={<VpcDetail />} />
      <Route path="subnets" element={<SubnetList />} />
      <Route path="subnets/create" element={<CreateSubnet />} />
      <Route path="route-tables" element={<RouteTableList />} />
      <Route path="route-tables/:id" element={<RouteTableDetail />} />
      <Route path="internet-gateways" element={<InternetGatewayList />} />
      <Route path="nat-gateways" element={<NatGatewayList />} />
      <Route path="nat-gateways/create" element={<CreateNatGateway />} />
      {/* generic links (search, home) open the hand-built pages */}
      <Route path="r/Instance" element={<Navigate to={`${B}/instances`} replace />} />
      <Route path="r/Instance/item" element={<RedirectItem field="InstanceId" to={(v) => `${B}/instances/${v}`} fallback={`${B}/instances`} />} />
      <Route path="r/Vpc/item" element={<RedirectItem field="VpcId" to={(v) => `${B}/vpcs/${v}`} fallback={`${B}/vpcs`} />} />
      <Route path="r/SecurityGroup/item" element={<RedirectItem field="GroupId" to={(v) => `${B}/security-groups/${v}`} fallback={`${B}/security-groups`} />} />
      <Route path="r/RouteTable/item" element={<RedirectItem field="RouteTableId" to={(v) => `${B}/route-tables/${v}`} fallback={`${B}/route-tables`} />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "ec2", Routes: Ec2Routes });
