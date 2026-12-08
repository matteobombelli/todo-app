import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// Names this build: compiled into the app and published as /build.txt, so src/pwa.tsx can tell a
// deploy from a worker the browser reinstalled from unchanged files. build.txt must stay out of the
// precache (globPatterns below) so it is always read from the network.
const buildId = Date.now().toString(36);
const buildIdFile: Plugin = {
  name: "build-id",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "build.txt", source: buildId });
  },
};

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(buildId) },
  plugins: [
    react(),
    buildIdFile,
    VitePWA({
      // src/pwa.tsx registers the worker itself, to pass updateViaCache: "none".
      injectRegister: false,
      registerType: "prompt",
      manifest: {
        name: "Todo",
        short_name: "Todo",
        start_url: "/",
        scope: "/",
        display: "standalone",
        // Phones stay upright. Honoured by installed apps on Android; iOS has no way for a web app
        // to lock rotation.
        orientation: "portrait",
        background_color: "#ffffff",
        theme_color: "#ffffff",
        icons: [
          { src: "/pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "/pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        navigateFallback: "/index.html",
        // Worker-owned paths: the API, MCP and the OAuth endpoints must always reach the network.
        navigateFallbackDenylist: [/^\/api\//, /^\/mcp/, /^\/authorize/, /^\/connect\//, /^\/token/, /^\/register/, /^\/\.well-known\//],
        cleanupOutdatedCaches: true,
        importScripts: ["/push-sw.js"],
      },
    }),
  ],
  server: {
    proxy: {
      "/api": "http://localhost:8787",
    },
  },
});
