import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";

/**
 * island.thegrandeur.studio. Two pages from one build:
 *   index.html  the landing page
 *   demo.html   the real island (../src) running with a stand-in backend, shown in the landing
 *               page's notch through an iframe
 */
export default defineConfig({
  root: __dirname,
  base: "/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@app": resolve(__dirname, "../src") } },
  server: { port: 5180, strictPort: true, fs: { allow: [resolve(__dirname, "..")] } },
  build: {
    outDir: resolve(__dirname, "dist"),
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: {
      output: {
        // Libraries in their own long-cached files, shared by the page and the demo.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/[\/](gsap|lenis)[\/]|@gsap/.test(id)) return "gsap";
          if (/[\/](react|react-dom|scheduler)[\/]/.test(id)) return "react";
          if (/[\/]motion/.test(id) || id.includes("framer")) return "motion";
          return undefined;
        },
      },
      input: { index: resolve(__dirname, "index.html"), demo: resolve(__dirname, "demo.html") } },
  },
});
