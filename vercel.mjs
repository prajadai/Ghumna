// Evaluated by Vercel at build time. The browser always calls its own origin.
import { routes } from "@vercel/config/v1";

const origin = process.env.BACKEND_ORIGIN?.trim();
if (!origin) {
  throw new Error("Set BACKEND_ORIGIN in the Vercel environment for this deployment before building.");
}
const backend = URL.canParse(origin) ? new URL(origin) : null;
if (!backend || backend.protocol !== "https:" || backend.href !== backend.origin + "/") {
  throw new Error(
    "BACKEND_ORIGIN must be the HTTPS origin of the Render service",
  );
}
export const config = {
  framework: "vite",
  buildCommand: "npm run build",
  outputDirectory: "dist",
  rewrites: [
    routes.rewrite("/api/:path*", `${backend.origin}/api/:path*`),
    { source: "/((?!assets/|api/|.*\\.[^/]+$).*)", destination: "/index.html" },
  ],
  headers: [
    {
      source: "/(.*)",
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    },
  ],
};
