customElements.define(
  "afreact-compiled-example",
  class extends HTMLElement {
    connectedCallback() {
      this.textContent = "Example widget";
    }
  },
);
