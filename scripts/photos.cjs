// Node 22.18+ from repository root, no project dependency required.
// npm install --prefix .tools sharp@0.34.5
// node scripts/photos.cjs
const sharp = require(require.resolve("sharp", { paths: [".tools", "."] }));
const fs = require("node:fs");
const { photoNames, photoWidths } = require("../packages/shared/src/photos.ts");
const dir = "apps/web/public/images/rajcommando";
fs.mkdirSync(dir + "/responsive", { recursive: true });

async function generate(name) {
  const source = dir + "/" + name + ".webp";
  const bytes = [fs.statSync(source).size];
  for (const width of photoWidths(name)) {
    const result = await sharp(source).resize(width)
      .webp({ quality: width >= 960 ? 84 : 78, effort: 6 })
      .toFile(dir + "/responsive/" + name + "-" + width + ".webp");
    bytes.push(result.size);
  }
  console.log(name, bytes.map(n => (n / 1024).toFixed(1)).join(" "));
}
Promise.all(photoNames.map(generate)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
