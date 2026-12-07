// The optional combat sandbox never loads the formal game UI or its save repository.
const mode = new URLSearchParams(window.location.search).get("mode");
if (mode === "rebuild") {
  import("./rebuild.js");
} else if (mode === "sortie") {
  import("./sortie.js");
} else {
  import("./ui.js");
}
