import { Navigate, Route, Routes } from "react-router-dom";
import { GenericServiceRoutes } from "../../App";
import { registerPlugin } from "../index";
import { RedirectItem } from "../kit/routes";
import * as P from "./Pages";
import { B } from "./common";

function LambdaRoutes() {
  return (
    <Routes>
      <Route index element={<P.FunctionList />} />
      <Route path="functions" element={<Navigate to={B} replace />} />
      <Route path="functions/create" element={<P.CreateFunction />} />
      <Route path="functions/:name" element={<P.FunctionDetail />} />
      <Route path="r/Function" element={<Navigate to={B} replace />} />
      <Route path="r/Function/item" element={<RedirectItem field={["FunctionName", "FunctionArn"]} to={(v) => `${B}/functions/${encodeURIComponent(v.split(":function:").pop()!)}`} fallback={B} />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "lambda", Routes: LambdaRoutes });
