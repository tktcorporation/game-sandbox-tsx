// Produce a single file capable of running directly over file:// without a CDN.
import { build } from "vite";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
const textures = {};
for (const name of await readdir("public/alley")) {
  if (!name.endsWith(".webp")) continue;
  textures["/alley/" + name] = "data:image/webp;base64," + (await readFile("public/alley/" + name, "base64"));
}
const entry = "src/alley/main.ts";
const result = await build({
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    lib: { entry, formats: ["iife"], name: "Alley" },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const chunk = [result]
  .flat()
  .flatMap((x) => x.output)
  .find((x) => x.type === "chunk" && x.isEntry);
const page = (await readFile("alley/index.html", "utf8"))
  .replace("/alley/clouds.webp", textures["/alley/clouds.webp"])
  .replace(
    /<script type="module"[^>]*><\/script>/,
    () =>
      `<script id="textures" type="application/json">${JSON.stringify(textures)}</script><script>${chunk.code.replaceAll("</script", "<\\/script")}</script>`,
  );
await mkdir("dist", { recursive: true });
await writeFile("dist/alley.html", page);
console.log("dist/alley.html");
