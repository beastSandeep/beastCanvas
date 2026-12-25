import fs from "node:fs";
import path from "node:path";

export interface BeastMetaPluginOptions {
  /** Directory (relative to Vite project root) where `.meta` files are stored. Defaults to `"src/scenes"`. */
  metaDir?: string;
}

interface ViteMiddlewareServer {
  config: { root: string };
  close?: () => Promise<void>;
  middlewares: {
    use: (
      route: string,
      handler: (
        req: { method?: string; url?: string; on: (ev: string, cb: (chunk?: Buffer) => void) => void },
        res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (body?: string) => void },
        next: () => void,
      ) => void,
    ) => void;
  };
}

function safeName(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "project";
}

/**
 * Vite dev-server plugin that persists Beast Canvas Studio `.meta` files
 * directly to disk (matching Motion Canvas's real `*.meta` workflow).
 *
 * Writes:
 * - `<metaDir>/<project>.meta` (shared, preview, rendering, hud settings)
 * - `<metaDir>/<sceneName>.meta` (each scene's `waitUntil()` timeEvent offsets)
 */
export function beastCanvasMetaPlugin(options: BeastMetaPluginOptions = {}) {
  const metaDir = options.metaDir ?? "src/scenes";

  return {
    name: "beast-canvas-meta",
    config() {
      return {
        define: {
          // Prevents mathjax-full/js/components/version.js from calling eval('require') in browsers
          PACKAGE_VERSION: JSON.stringify("3.2.1"),
        },
        optimizeDeps: {
          esbuildOptions: {
            define: {
              PACKAGE_VERSION: JSON.stringify("3.2.1"),
            },
          },
        },
        server: {
          watch: {
            ignored: ["**/*.meta"],
          },
        },
      };
    },
    configureServer(server: ViteMiddlewareServer) {
      const targetDir = path.resolve(server.config.root, metaDir);

      server.middlewares.use("/__beast_shutdown", (req, res, next) => {
        if (req.method !== "POST") {
          next();
          return;
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: true }));
        setTimeout(() => {
          const closePromise = server.close ? server.close() : Promise.resolve();
          void closePromise.finally(() => {
            process.exit(0);
          });
        }, 120);
      });

      server.middlewares.use("/__beast_meta", (req, res, next) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        const project = safeName(url.searchParams.get("name") ?? "project");
        const projectMetaPath = path.join(targetDir, `${project}.meta`);

        if (req.method === "GET") {
          if (!fs.existsSync(projectMetaPath)) {
            res.statusCode = 200;
            res.setHeader("Content-Type", "application/json");
            res.end("null");
            return;
          }
          try {
            const content = fs.readFileSync(projectMetaPath, "utf-8");
            res.statusCode = 200;
            res.setHeader("Content-Type", "application/json");
            res.end(content);
          } catch (err) {
            res.statusCode = 500;
            res.end(err instanceof Error ? err.message : String(err));
          }
          return;
        }

        if (req.method === "POST") {
          let body = "";
          req.on("data", (chunk) => {
            if (chunk) body += chunk.toString("utf-8");
          });
          req.on("end", () => {
            try {
              const parsed = JSON.parse(body) as Record<string, unknown>;
              fs.mkdirSync(targetDir, { recursive: true });
              fs.writeFileSync(projectMetaPath, JSON.stringify(parsed, null, 2), "utf-8");

              // Also emit individual `<scene>.meta` files beside scene files
              const scenes = parsed.scenes as Record<string, unknown> | undefined;
              if (scenes && typeof scenes === "object") {
                for (const [sceneName, sceneMeta] of Object.entries(scenes)) {
                  const scenePath = path.join(targetDir, `${safeName(sceneName)}.meta`);
                  fs.writeFileSync(scenePath, JSON.stringify(sceneMeta, null, 2), "utf-8");
                }
              }

              res.statusCode = 200;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ ok: true, file: path.relative(server.config.root, projectMetaPath) }));
            } catch (err) {
              res.statusCode = 400;
              res.end(err instanceof Error ? err.message : String(err));
            }
          });
          return;
        }

        next();
      });
    },

    transform(code: string, id: string) {
      if (id.includes("node_modules") || !/\.[tj]sx?$/.test(id)) return null;
      if (!code.includes("createStudio(")) return null;

      // Map default-imported identifiers to their module specifiers
      const importMap = new Map<string, string>();
      const importRe = /import\s+([A-Za-z_$][\w$]*)\s+from\s+["']([^"']+)["']/g;
      let im: RegExpExecArray | null;
      while ((im = importRe.exec(code)) !== null) {
        importMap.set(im[1], im[2]);
      }

      // Extract scene identifiers inside `scenes: [ ... ]`
      const scenesMatch = /scenes\s*:\s*\[([^\]]*)\]/.exec(code);
      if (!scenesMatch) return null;
      const specs = scenesMatch[1]
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith("//"))
        .map((ident) => importMap.get(ident))
        .filter((s): s is string => Boolean(s));
      if (specs.length === 0) return null;

      // Reuse existing `const studio = createStudio(` handle, or bind one automatically
      const assigned = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*createStudio\s*\(/.exec(code);
      let handleName = assigned?.[1];
      let nextCode = code;
      if (!handleName) {
        handleName = "__bcStudio";
        nextCode = code.replace(/createStudio\s*\(/, "const __bcStudio = createStudio(");
      }

      const hmrSnippet = `\nif (import.meta.hot) {\n  import.meta.hot.accept(${JSON.stringify(specs)}, (__bcMods) => {\n    for (let __i = 0; __i < __bcMods.length; __i++) {\n      const __m = __bcMods[__i];\n      if (__m && __m.default && typeof ${handleName}.replaceScene === "function") {\n        ${handleName}.replaceScene(__i, __m.default);\n      }\n    }\n  });\n}\n`;
      return { code: nextCode + hmrSnippet, map: null };
    },
  };
}
