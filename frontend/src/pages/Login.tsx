import { useState } from "react";
import Alert from "@cloudscape-design/components/alert";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { api } from "../api";
import { Logo } from "../shell/Logo";

/** Login for CloudDeck's own optional access control (a local username/password from
 *  config.toml), not for any cloud provider account. */
export default function Login() {
  const [user, setUser] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.post("/api/auth/login", { username: user, password: pw });
      const next = new URLSearchParams(location.search).get("next");
      location.assign(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="cd-login">
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Form
          header={
            <Header variant="h1" description="This CloudDeck instance requires its local console login.">
              <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                <Logo size={30} />
                <span>CloudDeck</span>
              </SpaceBetween>
            </Header>
          }
          actions={<Button variant="primary" loading={busy}>Sign in to CloudDeck</Button>}
        >
          <Container>
            <SpaceBetween size="m">
              {err && <Alert type="error">{err}</Alert>}
              <FormField label="CloudDeck username">
                <Input value={user} autoFocus autoComplete="username" onChange={(e) => setUser(e.detail.value)} />
              </FormField>
              <FormField label="CloudDeck password">
                <Input value={pw} type="password" autoComplete="current-password" onChange={(e) => setPw(e.detail.value)} />
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </div>
  );
}
