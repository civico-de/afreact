import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import {
  angularOf,
  asError,
  bootstrapIsland,
  call,
  destroyIsland,
  islandModule,
  loadAngular,
} from "../angular/island";
import { addStylesheet, loadScript } from "../api/scripts";
import type { AfreactVars } from "../afform/source";
import { SMART_CHART_TAG, type DisplaySettings } from "./types";

type Assets = Exclude<AfreactVars["smartChart"], { error: string } | undefined>;

interface Props {
  search: string;
  display: string;
  formName: string;
  entity: unknown;
  settings?: DisplaySettings;
  readFormFilters: () => Record<string, unknown>;
  ownFilters: Record<string, unknown>;
  onLabels?: (labels: string[]) => void;
}

async function load(assets: Assets) {
  for (const href of assets.bundle.styles) addStylesheet(href);
  for (const src of assets.bundle.scripts) await loadScript(src);
  await loadAngular(assets.angular);
  return true;
}

/** SearchKit's base trait pauses automatic runs for a manual display. Its button may be in the provider's template. */
function needsSearchButton(html: unknown): boolean {
  if (typeof html !== "string") throw new Error(ts("Smart Chart is unavailable."));
  const parsed = new DOMParser().parseFromString(html, "text/html");
  return !parsed.querySelector(
    '[ng-include*="~/crmSearchDisplay/SearchButton.html"], [ng-click="$ctrl.onClickSearchButton()"]',
  );
}

/** Smart Chart renders its configured chart, controls and states; its parent fieldset belongs to React. */
export function SmartChart(props: Props) {
  const config = window.CRM.vars?.afreact?.smartChart;
  if (!config) return <p role="alert">{ts("Smart Chart is unavailable.")}</p>;
  if ("error" in config) return <p role="alert">{config.error}</p>;
  if (!props.settings || typeof props.entity !== "string") {
    return <p role="alert">{ts("Smart Chart display settings are unavailable.")}</p>;
  }
  return <ChartHost {...props} entity={props.entity} settings={props.settings} assets={config} />;
}

function ChartHost(props: Props & { assets: Assets; entity: string; settings: DisplaySettings }) {
  const { assets, display, entity, formName, search, settings } = props;
  const host = useRef<HTMLDivElement>(null);
  const scope = useRef<unknown>(null);
  const live = useRef(props);
  const [phase, setPhase] = useState<"loading" | "ready" | Error>("loading");
  const loaded = useQuery({
    queryKey: ["smartChart", assets.bundle.scripts, assets.angular.scripts],
    queryFn: () => load(assets),
    staleTime: Infinity,
  });
  useLayoutEffect(() => {
    live.current = props;
    if (scope.current) {
      Object.assign(Object(scope.current), { filters: props.ownFilters });
      call(scope.current, "$applyAsync");
    }
  });
  useLayoutEffect(() => {
    const parent = host.current;
    if (!parent || !loaded.isSuccess) return undefined;
    setPhase("loading");
    const ng = angularOf();
    const root = document.createElement("div");
    let rootScope: unknown;
    let disposed = false;
    async function mount(target: ParentNode) {
      call(call(ng, "element", root), "data", "$afFieldsetController", {
        getFormName: () => formName,
        getFilterValues: () => live.current.readFormFilters(),
      });
      const name = islandModule(ng, "afreact.smartChartHost", ["crmResource", "crmSmartChart"]);
      const injector = bootstrapIsland(ng, root, name, assets.angular.settings.angular.bundleUrl);
      rootScope = call(injector, "get", "$rootScope");
      if (!call(injector, "has", "crmSearchDisplaySmartChartDirective")) {
        throw new Error(ts("Smart Chart is unavailable."));
      }
      const template = call(injector, "get", "$templateRequest");
      const html = await Promise.resolve(
        call(template, "call", null, "~/crmSmartChart/smartChartCanvas.html"),
      );
      if (disposed) return;
      const childScope = call(rootScope, "$new");
      scope.current = childScope;
      Object.assign(Object(childScope), {
        search,
        display,
        settings: structuredClone(settings),
        filters: live.current.ownFilters,
        addTitle: (label: string) => live.current.onLabels?.([label]),
      });
      const chart = document.createElement(SMART_CHART_TAG);
      for (const binding of ["search", "display", "settings", "filters"])
        chart.setAttribute(binding, binding);
      chart.setAttribute("api-entity", entity);
      root.append(chart);
      target.append(root);
      call(call(call(injector, "get", "$compile"), "call", null, chart), "call", null, childScope);
      call(childScope, "$apply");
      if (settings.button && needsSearchButton(html)) {
        const button = document.createElement("div");
        button.setAttribute("ng-include", "'~/crmSearchDisplay/SearchButton.html'");
        Object.assign(Object(childScope), {
          $ctrl: call(call(ng, "element", chart), "controller", "crmSearchDisplaySmartChart"),
        });
        root.prepend(button);
        call(
          call(call(injector, "get", "$compile"), "call", null, button),
          "call",
          null,
          childScope,
        );
        call(childScope, "$apply");
      }
      setPhase("ready");
    }
    void mount(parent).catch((reason: unknown) => {
      if (!disposed) setPhase(asError(reason));
    });
    return () => {
      disposed = true;
      scope.current = null;
      destroyIsland(ng, rootScope, root);
    };
  }, [assets, display, entity, formName, loaded.isSuccess, search, settings]);
  const error = loaded.error ?? (phase instanceof Error ? phase : null);
  return (
    <>
      {!error && phase === "loading" && <p role="status">{ts("Loading…")}</p>}
      {error && (
        <p className="crm-error" role="alert">
          {ts("%1 could not load: %2", { 1: "Smart Chart", 2: error.message })}
        </p>
      )}
      <div ref={host} />
    </>
  );
}
