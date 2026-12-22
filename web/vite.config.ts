import react from "@vitejs/plugin-react";
import {defineConfig} from "vite";

// Relative base: the same build works under any path GitHub Pages serves it from.
export default defineConfig({
  base: "./",
  appType: "mpa", // a missing data file is a 404 here too, as on GitHub Pages
  plugins: [react()],
  define: {
    // Added to every data request, so a new deploy never reads cached old data.
    __BUILD_ID__: JSON.stringify(
      [process.env.DASHBOARD_DATA_SHA, process.env.GITHUB_SHA].map((sha) => sha?.slice(0, 8)).join("-"),
    ),
  },
});
