import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { I18nProvider } from "@cloudscape-design/components/i18n";
import enMessages from "@cloudscape-design/components/i18n/messages/all.en.json";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import ApiExplorer from "./generic/ApiExplorer";
import ResourceDetail from "./generic/ResourceDetail";
import ResourceForm from "./generic/ResourceForm";
import ResourceList from "./generic/ResourceList";
import ServiceHome from "./generic/ServiceHome";
import AllServices from "./pages/AllServices";
import Home from "./pages/Home";
import Login from "./pages/Login";
import { plugins } from "./plugins";
import "./plugins/all";
import { Footer, TopBar } from "./shell/TopBar";
import { AppProvider, useApp } from "./state";

/** Generic routes for one service; plugins render their own and fall back here. */
export function GenericServiceRoutes() {
  return (
    <Routes>
      <Route index element={<ServiceHome />} />
      <Route path="r/:resource" element={<ResourceList />} />
      <Route path="r/:resource/item" element={<ResourceDetail />} />
      <Route path="r/:resource/create" element={<ResourceForm mode="create" />} />
      <Route path="r/:resource/edit" element={<ResourceForm mode="edit" />} />
      <Route path="explorer" element={<ApiExplorer />} />
      <Route path="*" element={<Navigate to="." replace />} />
    </Routes>
  );
}

function ServiceRoutes() {
  const { service = "" } = useParams();
  const P = plugins[service]?.Routes;
  return P ? <P /> : <GenericServiceRoutes />;
}

function Shell() {
  const { metaError, meta } = useApp();
  return (
    <>
      <TopBar />
      {metaError ? (
        <Box padding="l">
          <Alert type="error" header="Cannot reach the CloudDeck server">{metaError}</Alert>
        </Box>
      ) : !meta ? null : (
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/services" element={<AllServices />} />
          <Route path="/s/:service/*" element={<ServiceRoutes />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
      <Footer />
    </>
  );
}

export default function App() {
  return (
    <I18nProvider locale="en" messages={[enMessages]}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="*"
            element={
              <AppProvider>
                <Shell />
              </AppProvider>
            }
          />
        </Routes>
      </BrowserRouter>
    </I18nProvider>
  );
}
