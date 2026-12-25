import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    // The same addresses as behind nginx, so the app never needs to know where the backend is.
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        ws: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
})
