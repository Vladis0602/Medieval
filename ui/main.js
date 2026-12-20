import { pickLayout } from "./layout.js";

/** Read the browser environment and tag <body> with the chosen layout. */
function applyLayout() {
  const env = {
    width: window.innerWidth,
    finePointer: window.matchMedia("(pointer: fine)").matches,
  };
  const { layout, input } = pickLayout(env);
  document.body.dataset.layout = layout;
  document.body.dataset.input = input;
  const info = document.getElementById("layout-info");
  info.textContent = `Layout: ${layout === "pc" ? "PC" : "Mobile"} · input: ${input} · width ${env.width}px`;
}

applyLayout();
window.addEventListener("resize", applyLayout);
