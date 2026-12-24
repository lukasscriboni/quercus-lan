const { execFileSync, spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const { setTimeout: sleep } = require("node:timers/promises");
const crypto = require("node:crypto");

if (!process.env.RUNNER_TEMP || process.env.GITHUB_ACTIONS !== "true") throw Error("Solo para CI");
const root = path.resolve("dist-electron/win-unpacked");
const db = path.join(process.env.RUNNER_TEMP, "quercus-test");
const exe = path.join(root, "Quercus.exe");
const app = path.join(root, "resources/app");
const modules = path.join(app, "node_modules");
const store = path.join(modules, ".pnpm");
const paths = [modules];
if (fs.existsSync(store)) {
  for (const name of fs.readdirSync(store)) {
    const dir = path.join(store, name, "node_modules");
    if (fs.existsSync(dir)) paths.push(dir);
  }
}
function pg(tool, args) {
  execFileSync(path.join(root, "postgres/bin", tool + ".exe"), args, { stdio: "inherit", timeout: 90000 });
}
async function test() {
  const args = ["-h", "127.0.0.1", "-p", "55432", "-U", "quercus"];
  process.env.PGCLIENTENCODING = "UTF8";
  pg("initdb", ["-D", db, "-U", "quercus", "-A", "trust", "--encoding=UTF8"]);
  pg("pg_ctl", ["-D", db, "-l", db + ".log", "-o", "-p 55432", "-w", "start"]);
  let server;
  try {
    pg("createdb", [...args, "quercus"]);
    pg("psql", [...args, "-X", "-q", "-d", "quercus", "-v", "ON_ERROR_STOP=1", "-f", path.join(root, "setup/initial.sql")]);
    const env = {
      ...process.env, ELECTRON_RUN_AS_NODE: "1", NODE_ENV: "production",
      PORT: "3210", HOSTNAME: "127.0.0.1", NODE_PATH: paths.join(path.delimiter),
      DATABASE_URL: "postgresql://quercus@127.0.0.1:55432/quercus",
      SESSION_SECRET: crypto.randomBytes(48).toString("hex")
    };
    const output = execFileSync(exe, [path.join(root, "setup/initialize.js")], { env, encoding: "utf8", timeout: 60000 });
    const password = output.match(/Clave: ([0-9a-f]{24})/)?.[1];
    if (!password) throw Error("No se generó la clave inicial");
    server = spawn(exe, ["server.js"], { env, cwd: app, stdio: "inherit" });
    const url = "http://127.0.0.1:3210/api/";
    for (let attempt = 0; attempt < 60; attempt++) {
      if (server.exitCode !== null) throw Error("Servidor detenido");
      const health = await fetch(url + "health", { signal: AbortSignal.timeout(2000) }).catch(() => null);
      if (health?.ok) break;
      await sleep(1000);
    }
    const result = await fetch(url + "auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password })
    });
    if (!result.ok || !(await result.json()).ok) throw Error("Fallo de login " + result.status);
    console.log("Base limpia, servidor y acceso admin verificados");
  } finally {
    server?.kill();
    pg("pg_ctl", ["-D", db, "-m", "fast", "-w", "stop"]);
  }
}
test().catch(error => { console.error(error.message); process.exitCode = 1; });
