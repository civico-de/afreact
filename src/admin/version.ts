import { createContext, useContext } from "react";
import { coreHas } from "../coreVersion";

/** The running core's version, which the builder page hands the element. */
export const CoreVersion = createContext<string | null>(null);

/** coreHas() for the running core. */
export function useCoreHas(firstOnBranch: Record<string, string>): boolean {
  const version = useContext(CoreVersion);
  if (version === null) throw new Error("useCoreHas needs the builder's core version");
  return coreHas(version, firstOnBranch);
}
