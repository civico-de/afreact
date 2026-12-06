import { createRoot } from "react-dom/client";
import { Monaco, type MonacoEditor, type MonacoOptions } from "../admin/afform/Monaco";

interface MessageEditor {
  value: string;
  editable: boolean;
  original: string;
  label: string;
  vs?: string;
  options: MonacoOptions;
}

/** Angular owns the live message record; React owns the editor subtree. */
export function mountMonaco(element: HTMLElement, onChange: (value: string) => void) {
  const root = createRoot(element);
  let editor: MonacoEditor | null = null;
  let props: MessageEditor | undefined;
  let queued = "";
  const insert = (text: string) => {
    if (!props?.editable) return;
    if (!editor) {
      queued += text;
      return;
    }
    editor.executeEdits("tokens", [{ range: editor.getSelection(), text, forceMoveMarkers: true }]);
    editor.focus();
  };
  const register = (view: MonacoEditor | null) => {
    editor = view;
    if (view && queued) {
      const text = queued;
      queued = "";
      insert(text);
    }
  };
  return {
    update(next: MessageEditor) {
      if (!next.editable || (props && next.value !== props.value)) queued = "";
      props = next;
      root.render(<Monaco {...next} onChange={onChange} onEditor={register} />);
    },
    insert,
    destroy() {
      root.unmount();
      editor = null;
    },
  };
}
