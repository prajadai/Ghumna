// Start the native FastAPI service with credentials pulled by the Neon CLI.
import { existsSync } from "node:fs";
import { spawnSync, spawn } from "node:child_process";
import { resolve } from "node:path";

process.loadEnvFile(existsSync(".env.local") ? ".env.local" : ".env");
if (!process.env.DATABASE_URL || !process.env.DATABASE_URL_UNPOOLED) {
  throw new Error("Run neon deploy to pull the pooled and direct database URLs.");
}
const python = resolve(".venv/bin/python");
const options = { cwd: "backend", stdio: "inherit" };
const migration = spawnSync(python, ["-m", "alembic", "upgrade", "head"], options);
if (migration.error) throw migration.error;
if (migration.status !== 0) process.exit(migration.status ?? 1);
const api = spawn(python, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", process.env.API_PORT || "8000"], {
  ...options, env: { ...process.env, COOKIE_SECURE: "false" }
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => api.kill(signal));
api.on("exit", code => process.exit(code ?? 0));
