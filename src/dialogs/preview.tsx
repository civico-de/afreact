import { useId, useState, type ReactNode } from "react";
import { TabList, TabPanel } from "../admin/widgets/Tabs";

/** Angular's == operator also compares numeric strings and empty arrays to numbers. */
export function angularEqual(left: unknown, right: unknown): boolean {
  // oxlint-disable-next-line eqeqeq -- Compiled Angular equality must use JavaScript's abstract equality.
  return left == right;
}

const rowKeys = new WeakMap<object, number>();
let lastKey = 0;

/** ngRepeat tracks objects by identity across changes to the collection. */
export function repeatKey(value: unknown): string {
  if (typeof value !== "object" || value === null) return typeof value + ":" + String(value);
  let key = rowKeys.get(value);
  if (!key) {
    key = ++lastKey;
    rowKeys.set(value, key);
  }
  return "object:" + String(key);
}

/** Isolate mailing content and allow user-activated links. deviation:mailing-preview-document */
export function PreviewFrame({ html, title }: { html?: string; title: string }) {
  return (
    <iframe
      title={title}
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      srcDoc={html ?? ""}
      style={{ width: "100%", height: "100%", minHeight: 250, border: 0 }}
    />
  );
}

interface PreviewTab {
  key: string;
  label: string;
  content: ReactNode;
}
export function PreviewTabs({ tabs }: { tabs: PreviewTab[] }) {
  const base = useId();
  const [chosen, setChosen] = useState(tabs[0]?.key ?? "");
  return (
    <div>
      <TabList base={base} items={tabs} active={chosen} onSelect={setChosen} />
      {tabs.map((tab) => (
        <TabPanel key={tab.key} base={base} tab={tab.key} active={chosen}>
          {tab.content}
        </TabPanel>
      ))}
    </div>
  );
}
