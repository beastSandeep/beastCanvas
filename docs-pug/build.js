import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pug from "pug";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, "dist");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const PAGES = [
  { file: "intro", out: "index.html", title: "Overview" },
  { file: "installation", out: "installation.html", title: "Installation & Setup" },
  { file: "signals", out: "signals.html", title: "Signals & Decorators" },
  { file: "animation", out: "animation.html", title: "Animation & Presets" },
  { file: "shapes-2d", out: "shapes-2d.html", title: "Node, Shape, Txt & LaTeX" },
  { file: "svg-and-media", out: "svg-and-media.html", title: "SVG, Img & Video" },
  { file: "textures-and-fx", out: "textures-and-fx.html", title: "Textures, Blend & Shaders" },
  { file: "shapes-3d", out: "shapes-3d.html", title: "3D Mesh, Deform & Lights" },
  { file: "studio-and-export", out: "studio-and-export.html", title: "Studio, Audio & Export" },
];

for (const p of PAGES) {
  const html = pug.renderFile(path.join(__dirname, "views", "pages", `${p.file}.pug`), {
    activePage: p.file,
    pageTitle: p.title,
  });
  fs.writeFileSync(path.join(outDir, p.out), html, "utf-8");
  console.log(`Built dist/${p.out} (${(Buffer.byteLength(html) / 1024).toFixed(1)} kB)`);
}
