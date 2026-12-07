import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { GenericServiceRoutes } from "../../App";
import { registerPlugin } from "../index";
import BucketPage from "./Bucket";
import Buckets from "./Buckets";
import CreateBucket from "./CreateBucket";
import ObjectPage from "./ObjectPage";
import { BASE, bucketHref, objectHref } from "./common";

/** Generic links (search, home counts) to buckets/objects open the hand-built pages instead. */
function RedirectGeneric({ kind }: { kind: "bucket" | "object" }) {
  const q = new URLSearchParams(useLocation().search);
  if (kind === "bucket") {
    const b = q.get("Name") ?? q.get("Bucket");
    return <Navigate to={b ? bucketHref(b) : BASE} replace />;
  }
  const b = q.get("$parent.Bucket") ?? q.get("Bucket");
  const k = q.get("Key");
  return <Navigate to={b && k ? objectHref(b, k) : b ? bucketHref(b) : BASE} replace />;
}

function S3Routes() {
  return (
    <Routes>
      <Route index element={<Buckets />} />
      <Route path="buckets/create" element={<CreateBucket />} />
      <Route path="buckets/:bucket" element={<BucketPage />} />
      <Route path="buckets/:bucket/object" element={<ObjectPage />} />
      <Route path="r/Bucket" element={<Navigate to={BASE} replace />} />
      <Route path="r/Bucket/item" element={<RedirectGeneric kind="bucket" />} />
      <Route path="r/Bucket/create" element={<Navigate to={`${BASE}/buckets/create`} replace />} />
      <Route path="r/Object/item" element={<RedirectGeneric kind="object" />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "s3", Routes: S3Routes });
