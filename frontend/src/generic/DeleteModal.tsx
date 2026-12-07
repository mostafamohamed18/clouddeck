import { useEffect, useState } from "react";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";

/** Type-to-confirm delete. Single item: type its name; several: type "delete". */
export function DeleteModal({
  visible,
  noun,
  names,
  onCancel,
  onConfirm,
  warning,
  verb = "Delete",
  confirmPhrase,
}: {
  visible: boolean;
  noun: string;
  names: string[];
  onCancel: () => void;
  onConfirm: () => Promise<void>;
  warning?: string;
  /** e.g. "Empty" */
  verb?: string;
  /** what the user must type; default: the item's name, or "delete" for several */
  confirmPhrase?: string;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (visible) {
      setText("");
      setErr(null);
      setBusy(false);
    }
  }, [visible]);
  const phrase = confirmPhrase ?? (names.length === 1 ? names[0] : "delete");
  const ok = text === phrase;
  const submit = async () => {
    if (!ok) return;
    setBusy(true);
    setErr(null);
    try {
      await onConfirm();
    } catch (e) {
      setErr(String((e as Error).message ?? e));
      setBusy(false);
    }
  };
  return (
    <Modal
      visible={visible}
      onDismiss={() => !busy && onCancel()}
      header={`${verb} ${names.length === 1 ? noun.toLowerCase() : `${names.length} ${noun.toLowerCase()}s`}?`}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit} disabled={!ok} loading={busy} data-testid="confirm-delete">
              {verb}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box>
          {names.length === 1 ? (
            <>
              {verb === "Delete" ? "Permanently delete" : verb} <b>{names[0]}</b>? You can't undo this action.
            </>
          ) : (
            <>
              Permanently delete {names.length} items? You can't undo this action.
              <ul>
                {names.slice(0, 10).map((n) => (
                  <li key={n}>{n}</li>
                ))}
                {names.length > 10 && <li>…and {names.length - 10} more</li>}
              </ul>
            </>
          )}
        </Box>
        {warning && <Alert type="warning">{warning}</Alert>}
        <FormField label={<>To confirm, type <i>{phrase}</i> in the field.</>}>
          <Input
            value={text}
            placeholder={phrase}
            ariaLabel="Delete confirmation"
            onChange={(e) => setText(e.detail.value)}
            onKeyDown={(e) => e.detail.key === "Enter" && submit()}
            data-testid="delete-confirm-input"
          />
        </FormField>
        {err && <Alert type="error">{err}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}
