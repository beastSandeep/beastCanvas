import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 4174;

const PAGES = [
  { file: "intro", route: "index.html", title: "Overview" },
  { file: "installation", route: "installation.html", title: "Installation & Setup" },
  { file: "signals", route: "signals.html", title: "Signals & Decorators" },
  { file: "animation", route: "animation.html", title: "Animation & Presets" },
  { file: "shapes-2d", route: "shapes-2d.html", title: "Node, Shape, Txt & LaTeX" },
  { file: "svg-and-media", route: "svg-and-media.html", title: "SVG, Img & Video" },
  { file: "textures-and-fx", route: "textures-and-fx.html", title: "Textures, Blend & Shaders" },
  { file: "shapes-3d", route: "shapes-3d.html", title: "3D Mesh, Deform & Lights" },
  { file: "studio-and-export", route: "studio-and-export.html", title: "Studio, Audio & Export" },
];

app.set("view engine", "pug");
app.set("views", path.join(__dirname, "views"));

app.get("/", (_req, res) => {
  res.render("pages/intro", { activePage: "intro", pageTitle: "Overview" });
});

for (const p of PAGES) {
  app.get(`/${p.route}`, (_req, res) => {
    res.render(`pages/${p.file}`, { activePage: p.file, pageTitle: p.title });
  });
}

app.listen(PORT, () => {
  console.log(`Beast Canvas Pug Docs running at http://localhost:${PORT}`);
});
