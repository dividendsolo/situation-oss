import { Controller } from "@hotwired/stimulus";

export default class extends Controller {
  connect() {
    this.onClick = (event) => {
      const button = event.target.closest?.(".wire-original");
      if (button) this.toggle(button);
    };
    this.element.addEventListener("click", this.onClick);
  }

  disconnect() {
    this.element.removeEventListener("click", this.onClick);
  }

  toggle(button) {
    const row = button.closest("li");
    if (!row) return;
    const original = row.classList.toggle("show-original");
    button.setAttribute("aria-pressed", String(original));
  }
}
