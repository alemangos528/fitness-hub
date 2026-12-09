// Renders public/icon.svg to the PNG sizes iPhone/iPad and Android want.
// Run: node scripts/make-icons.mjs   (needs Playwright: NODE_PATH=$(npm root -g) if installed globally)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFile } from "node:fs/promises";
const svg = await readFile(new URL("../public/icon.svg", import.meta.url), "utf8");
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, square] of [["icon-192.png", 192], ["icon-512.png", 512], ["apple-touch-icon.png", 180, true]]) {
  // iOS rounds the corners itself, so its icon is a full square.
  const art = square ? svg.replace('rx="112"', 'rx="0"') : svg;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${art.replace("<svg ", `<svg width="${size}" height="${size}" `)}`);
  await page.screenshot({ path: new URL(`../public/${name}`, import.meta.url).pathname, omitBackground: true });
}
await browser.close();
