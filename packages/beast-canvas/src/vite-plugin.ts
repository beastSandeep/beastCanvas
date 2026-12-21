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
            res.statusCode = 404;
            res.end();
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
  };
}
