import { Controller } from "@hotwired/stimulus";

export default class extends Controller {
  connect() {
    this.onCopyClick = (event) => {
      const button = event.target.closest(".wire-copy");
      if (!button) return;
      this.copy(button);
    };
    this.element.addEventListener("click", this.onCopyClick);
  }

  disconnect() {
    if (this.onCopyClick)
      this.element.removeEventListener("click", this.onCopyClick);
  }

  copy(button) {
    const id = button.closest("li")?.dataset.headlineId;
    if (!id) return;

    const url = `${window.location.origin}/s/${id}`;
    navigator.clipboard.writeText(url).then(() => {
      const icon = button.innerHTML;
      button.innerHTML = '<span class="wire-copy-say">COPIED</span>';
      button.classList.add("copied");
      setTimeout(() => {
        button.innerHTML = icon;
        button.classList.remove("copied");
      }, 1500);
    });
  }
}
