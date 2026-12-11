import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev mode: UI on http://127.0.0.1:5173, API calls forwarded to the backend on port 3000.
// Normal use: `npm run build` → the backend serves frontend/dist at http://127.0.0.1:3000.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: { "/api": "http://127.0.0.1:3000" },
  },
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
