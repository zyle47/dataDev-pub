// Runs before the first paint, so the page never flashes in the wrong theme.
var saved = null
try { saved = localStorage.getItem("theme") } catch (e) {}
document.documentElement.dataset.theme =
  saved === "dark" || saved === "light" ? saved : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
