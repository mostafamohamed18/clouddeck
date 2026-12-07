import { Navigate, Route, Routes } from "react-router-dom";
import { GenericServiceRoutes } from "../../App";
import { registerPlugin } from "../index";
import { RedirectItem } from "../kit/routes";
import * as P from "./Pages";
import { B } from "./Pages";

function DynamoRoutes() {
  return (
    <Routes>
      <Route index element={<P.Dashboard />} />
      <Route path="tables" element={<P.TableList />} />
      <Route path="tables/create" element={<P.CreateTable />} />
      <Route path="tables/:name" element={<P.TableDetail />} />
      <Route path="explore" element={<P.ExploreItems />} />
      <Route path="partiql" element={<P.PartiQL />} />
      <Route path="r/Table" element={<Navigate to={`${B}/tables`} replace />} />
      <Route path="r/Table/item" element={<RedirectItem field={["TableName", "$item"]} to={(v) => `${B}/tables/${encodeURIComponent(v)}`} fallback={`${B}/tables`} />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "dynamodb", Routes: DynamoRoutes });
