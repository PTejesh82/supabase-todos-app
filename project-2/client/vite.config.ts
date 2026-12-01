import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, /api is proxied to the local server so no CORS setup is needed.
// In production, set VITE_API_URL to the deployed server's origin.
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Split big libraries into their own cacheable chunks
        manualChunks: {
          mui: ["@mui/material", "@emotion/react", "@emotion/styled"],
          charts: ["@mui/x-charts"],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:4000",
    },
  },
});
