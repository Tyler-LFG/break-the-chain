import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative, so that the build works from any folder, including a GitHub Pages project site.
  base: "./",
  plugins: [react()],
  test: { include: ["test/**/*.test.ts"] },
});
