import { defineConfig, loadEnv, Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import { localLauncherPlugin } from "../scripts/local-launcher-plugin";

const sharedSrc = fileURLToPath(new URL("../shared/src", import.meta.url));
const contentDir = fileURLToPath(new URL("../content", import.meta.url));
const sharedPublicDir = fileURLToPath(new URL("../content/public", import.meta.url));
const appPublicDir = fileURLToPath(new URL("./public", import.meta.url));

function publicSiteAssets(repoBase: string, assetBase: string): Plugin {
  return {
    name: "public-site-assets",
    transformIndexHtml(html, { server, bundle }) {
      const workChunks: Record<string, string> = {};
      for (const output of Object.values(bundle ?? {})) {
        if (output.type === "chunk" && (output.name === "WorksPage" || output.name === "WorkDetailPage")) {
          workChunks[output.name] = output.fileName;
        }
      }
      return html.replaceAll("__REPOSITORY_BASE__", repoBase)
        .replaceAll("__ASSET_BASE__", assetBase)
        .replace("__WORK_PAGE_CHUNKS__", JSON.stringify(workChunks))
        .replace("<!-- public-content-preload -->", server ? "" : '<link rel="preload" as="fetch" crossorigin href="./site-content.json" />')
        .replace("__FAVICON__", server ? "favicon-yl.png" : "favicon-yl-48.png")
        .replace("__TOUCH_ICON__", server ? "favicon-yl.png" : "favicon-yl-180.png");
    },
    configureServer(server) {
      server.middlewares.use("/favicon-yl.png", (_req, res, next) => {
        const icon = fs.createReadStream(path.join(appPublicDir, "favicon-yl.png"));
        icon.once("error", next);
        res.setHeader("Content-Type", "image/png");
        icon.pipe(res);
      });
    },
    async writeBundle({ dir }) {
      const { writePublicMedia } = await import("./build/publicMedia");
      const outDir = path.resolve(dir ?? "dist");
      fs.cpSync(appPublicDir, outDir, { recursive: true, force: true });
      const notFoundPath = path.join(outDir, "404.html");
      fs.writeFileSync(notFoundPath, fs.readFileSync(notFoundPath, "utf8").replaceAll("__REPOSITORY_BASE__", repoBase));
      await writePublicMedia(outDir, sharedPublicDir, path.join(appPublicDir, "favicon-yl.png"), message => this.warn(message));
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const repoBase = (env.VITE_REPOSITORY_BASE || "/YvanLouise-web/").replace(/[^a-zA-Z0-9_./-]/g, "");
  const assetBase = (env.VITE_BASE_PATH || "/").replace(/[^a-zA-Z0-9_./-]/g, "");

  return {
    plugins: [react(), publicSiteAssets(repoBase, assetBase), localLauncherPlugin("public-site", path.dirname(contentDir), env.VITE_API_BASE_URL?.trim() || "")],
    define: mode === "production" ? {
      "import.meta.env.VITE_API_BASE_URL": JSON.stringify(""),
      "import.meta.env.VITE_SITE_RUNTIME": JSON.stringify("public")
    } : {},
    resolve: {
      alias: {
        "@shared": sharedSrc,
        "@content": contentDir
      }
    },
    publicDir: sharedPublicDir,
    base: "./",
    build: {
      rollupOptions: {
        output: {
          entryFileNames: "assets/public-site-[hash].js",
          chunkFileNames: "assets/[name]-[hash].js",
          assetFileNames: (assetInfo) => {
            if (assetInfo.name?.endsWith(".css")) {
              return "assets/public-site-[hash].css";
            }

            return "assets/[name]-[hash][extname]";
          }
        }
      }
    },
    server: {
      host: "0.0.0.0",
      port: 5173,
      strictPort: true
    },
    preview: {
      host: "0.0.0.0",
      port: 4173,
      strictPort: true
    }
  };
});
