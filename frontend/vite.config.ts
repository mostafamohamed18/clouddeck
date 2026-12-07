import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev-only settings come from the environment; nothing host-specific is committed.
//   CLOUDDECK_DEV_HOST      address the dev server binds (default 127.0.0.1)
//   CLOUDDECK_DEV_PORT      dev server port (default 5173)
//   CLOUDDECK_ALLOWED_HOSTS comma-separated Host headers to accept (default: loopback only)
//   CLOUDDECK_DEV_BACKEND   FastAPI backend to proxy /api to (default http://127.0.0.1:3001)
const env = process.env;
const allowedHosts = (env.CLOUDDECK_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "../backend/clouddeck/static",
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
  server: {
    host: env.CLOUDDECK_DEV_HOST ?? "127.0.0.1",
    port: Number(env.CLOUDDECK_DEV_PORT ?? 5173),
    strictPort: true,
    allowedHosts: allowedHosts.length ? allowedHosts : undefined,
    proxy: {
      "/api": {
        target: env.CLOUDDECK_DEV_BACKEND ?? "http://127.0.0.1:3001",
        // Backend's allowed-hosts check sees the loopback host, not the browser's.
        changeOrigin: true,
      },
    },
  },
});
