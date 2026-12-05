/** Scripts run in insertion order. A module uses the import map of the current document. */
function insertScript(src: string, type?: "module"): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    if (type) script.type = type;
    script.src = src;
    script.async = false;
    script.addEventListener("load", () => {
      resolve();
    });
    script.addEventListener("error", () => {
      reject(new Error(ts("Could not load %1.", { 1: src })));
    });
    document.head.append(script);
  });
}

export function loadScript(src: string): Promise<void> {
  return insertScript(src);
}

/** CiviCRM uses an import map or es-module-shims, depending on the page loader. */
export async function loadModule(src: string): Promise<void> {
  const url = new URL(src, document.baseURI).href;
  const shim = (window as Window & { importShim?: (url: string) => Promise<unknown> }).importShim;
  if (shim) await shim(url);
  else await insertScript(url, "module");
}

/** A stylesheet the page does not have yet, under a relative or an absolute URL. */
export function addStylesheet(href: string): void {
  const url = new URL(href, document.baseURI).href;
  const present = [...document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]")];
  if (present.some((link) => link.href === url)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.append(link);
}
