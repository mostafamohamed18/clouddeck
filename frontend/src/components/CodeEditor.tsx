import { useEffect, useState } from "react";
import CsCodeEditor, { type CodeEditorProps } from "@cloudscape-design/components/code-editor";

// ace is loaded lazily so it stays out of the main bundle.
let acePromise: Promise<unknown> | null = null;
function loadAce() {
  if (!acePromise) {
    acePromise = (async () => {
      const ace = await import("ace-builds");
      await Promise.all([
        import("ace-builds/src-noconflict/mode-json"),
        import("ace-builds/src-noconflict/mode-javascript"),
        import("ace-builds/src-noconflict/mode-python"),
        import("ace-builds/src-noconflict/mode-yaml"),
        import("ace-builds/src-noconflict/mode-text"),
        import("ace-builds/src-noconflict/mode-ruby"),
        import("ace-builds/src-noconflict/mode-sh"),
        import("ace-builds/src-noconflict/mode-java"),
        import("ace-builds/src-noconflict/theme-cloud_editor"),
        import("ace-builds/src-noconflict/theme-cloud_editor_dark"),
        import("ace-builds/src-noconflict/ext-language_tools"),
      ]);
      return ace;
    })();
  }
  return acePromise;
}

const i18n: CodeEditorProps.I18nStrings = {
  loadingState: "Loading code editor",
  errorState: "There was an error loading the code editor.",
  errorStateRecovery: "Retry",
  editorGroupAriaLabel: "Code editor",
  statusBarGroupAriaLabel: "Status bar",
  cursorPosition: (row, column) => `Ln ${row}, Col ${column}`,
  errorsTab: "Errors",
  warningsTab: "Warnings",
  preferencesButtonAriaLabel: "Preferences",
  paneCloseButtonAriaLabel: "Close",
  preferencesModalHeader: "Preferences",
  preferencesModalCancel: "Cancel",
  preferencesModalConfirm: "Confirm",
  preferencesModalWrapLines: "Wrap lines",
  preferencesModalTheme: "Theme",
  preferencesModalLightThemes: "Light themes",
  preferencesModalDarkThemes: "Dark themes",
};

export function CodeEditor({
  value,
  onChange,
  language = "json",
  height = 320,
  ariaLabel,
}: {
  value: string;
  onChange?: (v: string) => void;
  language?: CodeEditorProps.Language;
  height?: number;
  ariaLabel?: string;
}) {
  const [ace, setAce] = useState<unknown>(undefined);
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState<CodeEditorProps.Preferences | undefined>(undefined);
  useEffect(() => {
    loadAce()
      .then(setAce)
      .finally(() => setLoading(false));
  }, []);
  return (
    <CsCodeEditor
      ace={ace}
      loading={loading}
      value={value}
      language={language}
      // Report every change at once (not the batched onDelayedChange): a quick "Save" right
      // after typing must see the latest text. The parent stores exactly what it is given,
      // so feeding it back as `value` does not move the cursor.
      onChange={(e) => onChange?.(e.detail.value)}
      preferences={prefs}
      onPreferencesChange={(e) => setPrefs(e.detail)}
      i18nStrings={i18n}
      editorContentHeight={height}
      ariaLabel={ariaLabel}
      themes={{ light: ["cloud_editor"], dark: ["cloud_editor_dark"] }}
    />
  );
}
