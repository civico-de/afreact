import { useContext, useEffect, useRef, useState } from "react";
import { FormContext } from "./Layout";
import { CAPTCHA_NOTES, captchaSiteKey, type CaptchaNotes } from "./support";
import type { ElementNode } from "./types";
import { Unsupported } from "./Unsupported";

interface WidgetOptions {
  sitekey: string;
  theme: string;
  callback: (response: string) => void;
  "expired-callback": () => void;
}

/** What the elements use of Google's reCAPTCHA v2 API and Cloudflare's Turnstile API, which match. */
interface CaptchaApi<Id> {
  render: (container: HTMLElement, options: WidgetOptions) => Id;
  reset: (widget: Id) => void;
  remove?: (widget: Id) => void;
}

interface Grecaptcha extends CaptchaApi<number> {
  execute?: (sitekey: string, options: { action: string }) => Promise<string>;
  ready: (callback: () => void) => void;
}

declare global {
  interface Window {
    grecaptcha?: Grecaptcha;
    turnstile?: CaptchaApi<string>;
  }
}

const RECAPTCHA_API = "https://www.google.com/recaptcha/api.js?render=explicit";
const TURNSTILE_API = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Renders a widget into its box and returns handles to reset and tear it down. */
type RenderWidget = (
  box: HTMLElement,
  options: WidgetOptions,
) => { reset: () => void; destroy: () => void };

function renderer<Id>(api: CaptchaApi<Id>): RenderWidget {
  return (box, options) => {
    const id = api.render(box, options);
    return {
      reset: () => {
        api.reset(id);
      },
      destroy: () => {
        api.remove?.(id);
        box.replaceChildren();
      },
    };
  };
}

const loadedScripts = new WeakSet<HTMLScriptElement>();
if (typeof document !== "undefined") {
  document.addEventListener(
    "load",
    (event) => {
      if (event.target instanceof HTMLScriptElement) loadedScripts.add(event.target);
    },
    true,
  );
}

/** Resource timing covers provider scripts that completed before afreact started listening. */
function scriptLoaded(script: HTMLScriptElement): boolean {
  return (
    loadedScripts.has(script) ||
    performance
      .getEntriesByName?.(script.src, "resource")
      .some((entry) => "initiatorType" in entry && entry.initiatorType === "script")
  );
}

/** A provider's script, once per page and not where the page has it; React renders the widget itself. */
function scriptLoader<Api>(
  src: string,
  current: () => Api | undefined,
  ready: (api: Api) => Promise<Api>,
  registration?: () => HTMLScriptElement | undefined,
): () => Promise<Api> {
  let loading: Promise<Api> | null = null;
  return () => {
    if (loading) return loading;
    const existing = registration?.();
    const present = current();
    if (present && (!registration || (existing && scriptLoaded(existing)))) return ready(present);
    const script = existing ?? document.createElement("script");
    loading = new Promise<Api>((resolve, reject) => {
      const fail = () => {
        script.remove();
        reject(new Error(ts("Could not load %1.", { 1: src })));
      };
      script.addEventListener(
        "load",
        () => {
          const api = current();
          if (api) resolve(ready(api));
          else fail();
        },
        { once: true },
      );
      script.addEventListener("error", fail, { once: true });
      if (!existing) {
        script.src = src;
        script.async = true;
        document.head.append(script);
      }
    }).finally(() => {
      loading = null;
    });
    return loading;
  };
}

function scoreRegistration(key: string) {
  return Array.from(document.scripts).find((script) => {
    if (!script.src) return false;
    const url = new URL(script.src);
    return (
      ["https://www.google.com", "https://www.recaptcha.net"].includes(url.origin) &&
      url.pathname === "/recaptcha/api.js" &&
      url.searchParams.getAll("render").includes(key)
    );
  });
}

const recaptchaLoader = (src: string, key?: string) =>
  scriptLoader(
    src,
    () => window.grecaptcha,
    (api) =>
      new Promise<Grecaptcha>((resolve) => {
        api.ready(() => {
          resolve(api);
        });
      }),
    key ? () => scoreRegistration(key) : undefined,
  );
const loadRecaptcha = recaptchaLoader(RECAPTCHA_API);
const scoreLoaders = new Map<string, () => Promise<Grecaptcha>>();
// Turnstile's explicit mode renders as soon as its script ran.
const loadTurnstile = scriptLoader(
  TURNSTILE_API,
  () => window.turnstile,
  (api) => Promise.resolve(api),
);

const recaptchaWidget = () => loadRecaptcha().then(renderer);
const turnstileWidget = () => loadTurnstile().then(renderer);

/** crm-recaptcha2: Google's checkbox. */
export function Recaptcha2({ node }: { node: ElementNode }) {
  return <Captcha node={node} notes={CAPTCHA_NOTES.recaptcha} load={recaptchaWidget} />;
}

/** FormProtection adds the public site key to the effective Afform markup. */
export function Recaptcha3({ node }: { node: ElementNode }) {
  const captcha = useContext(FormContext)?.captcha;
  if (!captcha) return <Unsupported what={CAPTCHA_NOTES.recaptcha3.outside} />;
  return captchaSiteKey(node) ? null : <Unsupported what={CAPTCHA_NOTES.recaptcha3.keyless} />;
}

// deviation:recaptcha3-submit-token
/** FormProtection validates the entire layout, including elements hidden by a form condition. */
export function scoreChallenge(nodes: ElementNode[], current: () => boolean) {
  if (!nodes.length) return undefined;
  return async () => {
    const keys = nodes.map(captchaSiteKey);
    const key = keys[0];
    if (!key || keys.some((other) => key !== other))
      throw new Error(ts("The form needs a configured reCAPTCHA site key."));
    const changed = ts("The form changed during reCAPTCHA verification. Please try again.");
    if (!current()) throw new Error(changed);
    let load = scoreLoaders.get(key);
    if (!load) {
      load = recaptchaLoader(
        "https://www.google.com/recaptcha/api.js?render=" + encodeURIComponent(key),
        key,
      );
      scoreLoaders.set(key, load);
    }
    const api = await load();
    if (!current()) throw new Error(changed);
    const token = await api.execute?.(key, { action: "validate_captcha" });
    if (!current()) throw new Error(changed);
    if (typeof token !== "string" || !token.trim())
      throw new Error(ts("Could not verify reCAPTCHA. Please try again."));
    return token;
  };
}

/** crm-turnstile: Cloudflare's checkbox, from formprotection. */
export function Turnstile({ node }: { node: ElementNode }) {
  return <Captcha node={node} notes={CAPTCHA_NOTES.turnstile} load={turnstileWidget} />;
}

/**
 * A captcha widget, whose response goes with the submission (AfreactForm's submit()).
 * After a failed submission the used response is void, so the widget starts over.
 */
function Captcha({
  node,
  notes,
  load,
}: {
  node: ElementNode;
  notes: CaptchaNotes;
  load: () => Promise<RenderWidget>;
}) {
  const captcha = useContext(FormContext)?.captcha;
  if (!captcha) return <Unsupported what={notes.outside} />;
  const sitekey = captchaSiteKey(node);
  // deviation:captcha-without-key-noted
  if (!sitekey) return <Unsupported what={notes.keyless} />;
  return (
    <Widget
      className={node["#tag"]}
      load={load}
      respond={captcha.respond}
      failures={captcha.failures}
      sitekey={sitekey}
      theme={
        typeof node.recaptchatheme === "string" && node.recaptchatheme
          ? node.recaptchatheme
          : "light"
      }
    />
  );
}

interface WidgetProps {
  className: string;
  load: () => Promise<RenderWidget>;
  respond: (response: string | null) => void;
  failures: number;
  sitekey: string;
  theme: string;
}

function Widget({ className, load, respond, failures, sitekey, theme }: WidgetProps) {
  const box = useRef<HTMLDivElement>(null);
  const reset = useRef<(() => void) | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    let destroy: (() => void) | null = null;
    setError(null);
    load()
      .then((render) => {
        if (!live || !box.current) return;
        const handle = render(box.current, {
          sitekey,
          theme,
          callback: respond,
          "expired-callback": () => {
            respond(null);
          },
        });
        reset.current = handle.reset;
        destroy = handle.destroy;
      })
      .catch((failure: unknown) => {
        if (live) setError(failure instanceof Error ? failure.message : String(failure));
      });
    return () => {
      live = false;
      reset.current = null;
      destroy?.();
      respond(null);
    };
  }, [load, respond, sitekey, theme]);

  useEffect(() => {
    // deviation:recaptcha-response-once
    if (failures && reset.current) {
      reset.current();
      respond(null);
    }
  }, [failures, respond]);

  return (
    <div className={className}>
      {error && (
        <p className="alert alert-danger" role="alert">
          {error}
        </p>
      )}
      <div ref={box} />
    </div>
  );
}
