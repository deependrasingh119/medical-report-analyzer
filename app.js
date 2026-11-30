const views = {
  overview: document.querySelector("#overview-view"),
  reports: document.querySelector("#reports-view"),
  clinicians: document.querySelector("#clinicians-view"),
};
const breadcrumb = document.querySelector("#breadcrumb-current");

function showView(name) {
  if (!views[name]) return;
  for (const [viewName, panel] of Object.entries(views)) {
    panel.hidden = viewName !== name;
  }
  for (const link of document.querySelectorAll(".nav-link")) {
    const active = link.dataset.view === name;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  breadcrumb.textContent = name === "overview" ? "Overview" : name === "reports" ? "My reports" : "For clinicians";
}

for (const link of document.querySelectorAll(".nav-link")) {
  link.addEventListener("click", () => showView(link.dataset.view));
}
for (const button of document.querySelectorAll("[data-go]")) {
  button.addEventListener("click", () => showView(button.dataset.go));
}
