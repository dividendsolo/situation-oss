import { Controller } from "@hotwired/stimulus";

export default class extends Controller {
  static values = { wire: { type: String, default: ".civ-wire" } };

  connect() {
    this.onTopClick = (event) => {
      if (!event.target.closest(".civ-top")) return;
      this.up();
    };
    this.element.addEventListener("click", this.onTopClick);
  }

  disconnect() {
    if (this.onTopClick)
      this.element.removeEventListener("click", this.onTopClick);
  }

  up() {
    this.element.querySelector(this.wireValue)?.scrollTo({
      top: 0,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }
}
