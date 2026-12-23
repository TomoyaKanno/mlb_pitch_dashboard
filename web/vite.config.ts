import react from "@vitejs/plugin-react";
import {defineConfig} from "vite";

/** Added to every data request, so a new deploy never reads cached old data. */
const build = [process.env.DASHBOARD_DATA_SHA, process.env.GITHUB_SHA].map((sha) => sha?.slice(0, 8)).join("-");

// Relative base: the same build works under any path GitHub Pages serves it from.
export default defineConfig({
  base: "./",
  appType: "mpa", // a missing data file is a 404 here too, as on GitHub Pages
  plugins: [react(), {
    name: "preload-meta",
    // Every page starts from this file, so the browser asks for it with the scripts.
    transformIndexHtml: () => [{
      tag: "link", injectTo: "head",
      attrs: {rel: "preload", as: "fetch", crossorigin: true, href: `data/meta.json?v=${build}`},
    }],
  }],
  define: {__BUILD_ID__: JSON.stringify(build)},
});
