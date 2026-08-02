import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [
        "card-emperor.jpg",
        "card-citizen.jpg",
        "card-slave.jpg",
        "card-back.jpg",
        "bgm.mp3",
        "apple-touch-icon.png",
      ],
      manifest: {
        name: "皇帝ゲーム オンライン対戦",
        short_name: "皇帝ゲーム",
        description: "皇帝・市民・奴隷の三すくみカード対戦ゲーム",
        theme_color: "#1c1917",
        background_color: "#1c1917",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
});
