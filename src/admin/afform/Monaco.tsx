import { useEffect, useEffectEvent, useRef, useState } from "react";
import { errorMessage } from "../../api/civi";
import { adminVars } from "../vars";

export interface MonacoEditor {
  getSelection: () => unknown;
  executeEdits: (
    source: string,
    edits: { range: unknown; text: string; forceMoveMarkers: boolean }[],
  ) => void;
  focus: () => void;
  getValue: () => string;
  setValue: (value: string) => void;
  updateOptions: (options: Record<string, unknown>) => void;
  onDidChangeModelContent: (listener: () => void) => { dispose: () => void };
  dispose: () => void;
}

interface MonacoApi {
  editor: {
    create: (element: HTMLElement, options: Record<string, unknown>) => MonacoEditor;
    createModel: (value: string, language: string) => TextModel;
    createDiffEditor: (
      element: HTMLElement,
      options: Record<string, unknown>,
    ) => {
      setModel: (models: { original: TextModel; modified: TextModel }) => void;
      getModifiedEditor: () => MonacoEditor;
      updateOptions: MonacoEditor["updateOptions"];
      dispose: () => void;
    };
  };
}

interface TextModel {
  getValue: () => string;
  setValue: (text: string) => void;
  dispose: () => void;
}

type AmdRequire = ((
  modules: string[],
  loaded: () => void,
  failed: (error: unknown) => void,
) => void) & {
  config: (options: { paths: Record<string, string> }) => void;
};

declare global {
  interface Window {
    /** The AMD loader Monaco ships (`vs/loader.js`), as core's crmMonaco module loads it. */
    require?: AmdRequire;
    monaco?: MonacoApi;
  }
}

let loading: Promise<MonacoApi> | null = null;

const loadScript = (src: string) =>
  new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => {
      resolve();
    };
    script.onerror = () => {
      reject(new Error(`Could not load ${src}.`));
    };
    document.head.append(script);
  });

/** crmMonaco: the editor from core's bower_components, loaded once on first use. */
function loadMonaco(vs?: string): Promise<MonacoApi> {
  loading ??= (async () => {
    if (!vs) throw new Error("The Monaco editor settings are not loaded.");
    if (!window.require) await loadScript(`${vs}/loader.js`);
    const amd = window.require;
    if (!amd) throw new Error("The Monaco loader did not start.");
    amd.config({ paths: { vs } });
    await new Promise<void>((resolve, reject) => {
      amd(["vs/editor/editor.main"], resolve, reject);
    });
    if (!window.monaco) throw new Error("The Monaco editor did not load.");
    return window.monaco;
  })();
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

function replaceValue(editor: MonacoEditor, value: string, updating: { current: boolean }) {
  updating.current = true;
  try {
    editor.setValue(value);
  } finally {
    updating.current = false;
  }
}

export interface MonacoOptions {
  language?: string;
  crmHeightPct?: number;
  wordWrap?: string;
  wordWrapColumn?: number;
  wordWrapMinified?: boolean;
  wrappingIndent?: string;
}

export function Monaco({
  value,
  editable,
  label,
  onChange,
  original = "",
  options = {},
  vs: resourcePath,
  onEditor,
}: {
  value: string;
  editable: boolean;
  label: string;
  onChange: (value: string) => void;
  original?: string;
  options?: MonacoOptions;
  vs?: string;
  onEditor?: (editor: MonacoEditor | null) => void;
}) {
  const vs = resourcePath ?? adminVars().monaco?.paths.vs;
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<MonacoEditor | null>(null);
  const comparison = useRef<TextModel | null>(null);
  const updating = useRef(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { language = "html", crmHeightPct = 0.7, ...wrapping } = options;
  const diff = Boolean(original);
  const current = useEffectEvent(() => ({
    value,
    original,
    readOnly: !editable,
    wrapping,
  }));
  const changed = useEffectEvent((text: string) => {
    if (editable && !updating.current) onChange(text);
  });
  const register = useEffectEvent((instance: MonacoEditor | null) => onEditor?.(instance));

  useEffect(() => {
    let live = true;
    let cleanup: (() => void) | undefined;
    setError(null);
    loadMonaco(vs)
      .then((monaco) => {
        if (!live || !host.current) return;
        const state = current();
        const dark =
          getComputedStyle(document.documentElement).colorScheme.includes("dark") ||
          window.matchMedia?.("(prefers-color-scheme: dark)").matches;
        const settings = {
          language,
          theme: dark ? "vs-dark" : "vs",
          wordWrap: "on",
          ...state.wrapping,
          readOnly: state.readOnly,
          ariaLabel: label,
          minimap: { enabled: false },
          automaticLayout: true,
        };
        let created: MonacoEditor;
        let dispose: () => void;
        if (diff) {
          const view = monaco.editor.createDiffEditor(host.current, {
            ...settings,
            renderSideBySide: false,
            enableSplitViewResizing: false,
            originalEditable: false,
          });
          const base = monaco.editor.createModel(state.original, language);
          const modified = monaco.editor.createModel(state.value, language);
          comparison.current = base;
          view.setModel({ original: base, modified });
          created = view.getModifiedEditor();
          dispose = () => {
            view.dispose();
            base.dispose();
            modified.dispose();
          };
        } else {
          created = monaco.editor.create(host.current, {
            ...settings,
            value: state.value,
          });
          dispose = () => {
            created.dispose();
          };
        }
        const listener = created.onDidChangeModelContent(() => {
          changed(created.getValue());
        });
        cleanup = () => {
          listener.dispose();
          dispose();
        };
        editor.current = created;
        register(created);
        setReady(true);
      })
      .catch((failure: unknown) => {
        if (live) setError(errorMessage(failure));
      });
    return () => {
      live = false;
      setReady(false);
      register(null);
      cleanup?.();
      editor.current = null;
      comparison.current = null;
    };
  }, [label, language, diff, vs]);

  useEffect(() => {
    if (editor.current && editor.current.getValue() !== value) {
      replaceValue(editor.current, value, updating);
    }
  }, [value]);

  useEffect(() => {
    if (comparison.current && comparison.current.getValue() !== original)
      comparison.current.setValue(original);
  }, [original]);

  useEffect(() => {
    editor.current?.updateOptions({ readOnly: !editable });
  }, [editable]);

  if (error)
    return (
      <p className="crm-error" role="alert">
        {error}
      </p>
    );
  return (
    <>
      {!ready && <p role="status">{ts("Loading…")}</p>}
      <div
        ref={host}
        className="crm-monaco-container"
        style={{ height: Math.round(crmHeightPct * window.innerHeight) }}
      />
    </>
  );
}
