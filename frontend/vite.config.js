import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath, URL } from "url";
export default defineConfig({
    resolve: {
        alias: {
            "@": fileURLToPath(new URL("./src", import.meta.url)),
        },
    },
    plugins: [
        react(),
        tailwindcss(),
        VitePWA({
            registerType: "autoUpdate",
            workbox: {
                globPatterns: ["**/*.{html,js,css,ico,png,svg}"],
            },
            manifest: {
                name: "Expense Divider",
                short_name: "ExpDiv",
                description: "Split expenses between people, offline-first",
                theme_color: "#1e40af",
                background_color: "#f8fafc",
                display: "standalone",
                icons: [
                    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
                    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
                ],
            },
        }),
    ],
});
