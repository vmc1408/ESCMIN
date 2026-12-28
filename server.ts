import express from "express";
import fs from "fs";
import http from "http";
import path from "path";

async function startServer() {
  const app = express();
  const PORT = 3000;
  const httpServer = http.createServer(app);

  // API routes go here FIRST
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/api/version", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const pkgPath = path.join(process.cwd(), "package.json");
      const versionStatePath = path.join(process.cwd(), "version.json");
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
      let updatedAt = "";
      try {
        const state = JSON.parse(fs.readFileSync(versionStatePath, "utf-8"));
        if (typeof state?.updatedAt === "string") updatedAt = state.updatedAt;
      } catch {}
      const version = typeof pkg?.version === "string" && pkg.version.trim() ? pkg.version.trim() : "";
      res.json({ version, updatedAt });
    } catch {
      res.status(500).json({ error: "version_unavailable" });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const viteReady = (async () => {
      const { createServer: createViteServer } = await import("vite");
      return createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
        },
        appType: "spa",
      });
    })();

    viteReady.catch((err) => {
      console.error("Failed to initialize Vite dev server:", err);
    });

    // HMR is disabled in this environment; serve a lightweight client shim
    // so Vite's dev client never attempts a failing WebSocket connection.
    const viteClientShim = `
const sheetsMap = new Map();
let lastInsertedStyle;
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url) {
  return url;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`;

    app.get("/@vite/client", (_req, res) => {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.send(viteClientShim);
    });

    app.use(async (req, res, next) => {
      try {
        const vite = await viteReady;
        return vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    // Serve static files in production
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (
          filePath.endsWith(".html") ||
          filePath.endsWith("sw.js") ||
          filePath.endsWith("manifest.webmanifest")
        ) {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        }
      }
    }));

    // Handle SPA fallback - never serve index.html for missing hashed assets
    app.use((req, res) => {
      if (req.path.startsWith("/assets/")) {
        return res.status(404).end();
      }
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
