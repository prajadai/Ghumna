import { defineConfig } from "vite";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  root: "frontend",
  plugins: [tailwind()],
  server: {
    proxy: { "/api": process.env.API_PROXY_TARGET || "http://127.0.0.1:8000" },
    watch: { usePolling: process.env.VITE_USE_POLLING === "true", interval: 500 },
  },
  build: { outDir: "../dist", emptyOutDir: true },
});
