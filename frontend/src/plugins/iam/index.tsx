import { Navigate, Route, Routes } from "react-router-dom";
import { GenericServiceRoutes } from "../../App";
import { registerPlugin } from "../index";
import { RedirectItem } from "../kit/routes";
import * as P from "./Pages";
import { B } from "./common";

function IamRoutes() {
  return (
    <Routes>
      <Route index element={<P.Dashboard />} />
      <Route path="users" element={<P.UserList />} />
      <Route path="users/create" element={<P.CreateUser />} />
      <Route path="users/:name" element={<P.UserDetail />} />
      <Route path="groups" element={<P.GroupList />} />
      <Route path="groups/create" element={<P.CreateGroup />} />
      <Route path="groups/:name" element={<P.GroupDetail />} />
      <Route path="roles" element={<P.RoleList />} />
      <Route path="roles/create" element={<P.CreateRole />} />
      <Route path="roles/:name" element={<P.RoleDetail />} />
      <Route path="policies" element={<P.PolicyList />} />
      <Route path="policies/create" element={<P.CreatePolicy />} />
      <Route path="policies/view" element={<P.PolicyDetail />} />
      <Route path="r/User" element={<Navigate to={`${B}/users`} replace />} />
      <Route path="r/Role" element={<Navigate to={`${B}/roles`} replace />} />
      <Route path="r/Group" element={<Navigate to={`${B}/groups`} replace />} />
      <Route path="r/User/item" element={<RedirectItem field="UserName" to={(v) => `${B}/users/${encodeURIComponent(v)}`} fallback={`${B}/users`} />} />
      <Route path="r/Role/item" element={<RedirectItem field="RoleName" to={(v) => `${B}/roles/${encodeURIComponent(v)}`} fallback={`${B}/roles`} />} />
      <Route path="r/Group/item" element={<RedirectItem field="GroupName" to={(v) => `${B}/groups/${encodeURIComponent(v)}`} fallback={`${B}/groups`} />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "iam", Routes: IamRoutes });
