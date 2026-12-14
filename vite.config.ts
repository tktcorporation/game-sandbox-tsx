import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  plugins: [cloudflare()],
  environments: {
    client: {
      build: {
        rolldownOptions: {
          input: { alley: "alley/index.html", main: "index.html", ringfall: "ringfall/index.html", keep: "keep/index.html", keepParts: "keep/parts/index.html" },
        },
      },
    },
  },
});
