// Component registrations and the template are resolved by the build.
export function classNames(value) {
  if (Array.isArray(value)) return value.map(classNames).filter(Boolean).join(" ");
  if (value && typeof value === "object")
    return Object.keys(value)
      .filter((key) => value[key])
      .join(" ");
  return typeof value === "string" ? value : "";
}

export function registerComponent(
  tag,
  { createRoot, flushSync, api4, factories, createController, view },
) {
  if (customElements.get(tag)) return;
  function mount(host) {
    const root = createRoot(host);
    const timers = new Set();
    let active = true;
    let queued = false;
    function paint() {
      if (active) root.render(view(controller));
    }
    function refresh() {
      if (queued || !active) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        paint();
      });
    }
    const proxies = new WeakMap();
    const originals = new WeakMap();
    function observe(value) {
      if (!value || typeof value !== "object") return value;
      const proto = Object.getPrototypeOf(value);
      if (proto && proto !== Object.prototype && !Array.isArray(value)) return value;
      if (proxies.has(value)) return proxies.get(value);
      const proxy = new Proxy(value, {
        get(target, key, receiver) {
          const field = Reflect.get(target, key, receiver);
          // A proxy must preserve the identity of a frozen data property.
          const descriptor = Object.getOwnPropertyDescriptor(target, key);
          if (descriptor && !descriptor.configurable && descriptor.writable === false) return field;
          return observe(field);
        },
        set(target, key, next, receiver) {
          const stored = originals.get(next) ?? next;
          const previous = Reflect.get(target, key, receiver);
          const changed = Reflect.set(target, key, stored, receiver);
          if (changed && !Object.is(previous, stored)) refresh();
          return changed;
        },
        deleteProperty(target, key) {
          const existed = Object.hasOwn(target, key);
          const deleted = Reflect.deleteProperty(target, key);
          if (deleted && existed) refresh();
          return deleted;
        },
      });
      proxies.set(value, proxy);
      originals.set(proxy, value);
      return proxy;
    }
    const controller = observe({});
    const services = new Map([
      ["crmApi4", api4],
      ["$q", { when: (value) => Promise.resolve(value) }],
      ["$element", [host]],
      [
        "$timeout",
        (fn, delay) => {
          const timer = setTimeout(() => {
            timers.delete(timer);
            if (active) {
              flushSync(paint);
              fn();
            }
          }, delay);
          timers.add(timer);
          return timer;
        },
      ],
    ]);
    function invoke(declaration, receiver) {
      return declaration.at(-1).apply(receiver, declaration.slice(0, -1).map(resolve));
    }
    function resolve(name) {
      if (!services.has(name)) services.set(name, invoke(factories[name]()));
      return services.get(name);
    }
    invoke(createController(), controller);
    controller.$onInit?.();
    paint();
    return () => {
      active = false;
      controller.$onDestroy?.();
      for (const id of timers) clearTimeout(id);
      root.unmount();
    };
  }

  class CompiledComponent extends HTMLElement {
    #remove;
    connectedCallback() {
      // React owns this child root. A detach and immediate reattach can reuse the same host.
      if (!this.#remove) this.#remove = mount(this);
    }
    disconnectedCallback() {
      queueMicrotask(() => {
        if (!this.isConnected && this.#remove) {
          this.#remove();
          this.#remove = undefined;
        }
      });
    }
  }

  customElements.define(tag, CompiledComponent);
}
