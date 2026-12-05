import { useQuery } from "@tanstack/react-query";
import { createElement } from "react";
import { errorMessage } from "../api/civi";
import { loadModule } from "../api/scripts";
import type { CompiledElementAsset } from "./source";

/** Load the provider with the same import map as afreact, including in a CRM.loadForm snippet. */
async function loadElement({ element, moduleUrl }: CompiledElementAsset): Promise<true> {
  await loadModule(moduleUrl);
  if (!customElements.get(element))
    throw new Error(ts("No extension defines the element %1.", { 1: element }));
  return true;
}

export function CompiledElement({ asset }: { asset: CompiledElementAsset }) {
  const loaded = useQuery({
    queryKey: ["compiledElement", asset.element, asset.moduleUrl],
    queryFn: () => loadElement(asset),
    staleTime: Infinity,
  });
  if (loaded.error)
    return (
      <p role="alert" className="alert alert-danger">
        {errorMessage(loaded.error)}
      </p>
    );
  return loaded.isSuccess ? createElement(asset.element) : <p role="status">{ts("Loading…")}</p>;
}
