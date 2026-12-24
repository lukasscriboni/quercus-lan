const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync, spawn } = require("node:child_process");
const { pipeline } = require("node:stream/promises");
const { setTimeout: sleep } = require("node:timers/promises");

const repo = "lukasscriboni/quercus-lan";
const root = require.main === module ? __dirname : process.env.QUERCUS_HOME || __dirname;
const dir = path.join(root, "updates");
const file = name => path.join(dir, name);
const get = name => fs.existsSync(file(name)) ? JSON.parse(fs.readFileSync(file(name), "utf8")) : null;
function save(name, value) {
  fs.writeFileSync(file(name + ".tmp"), JSON.stringify(value));
  fs.renameSync(file(name + ".tmp"), file(name));
}
function log(message) {
  try { fs.appendFileSync(file("update.log"), new Date().toISOString() + " " + message + "\n"); } catch {}
}
function release(data, current) {
  if (data.draft || data.prerelease || !/^quercus-[1-9]\d{0,12}$/.test(data.tag_name)) return null;
  const version = Number(data.tag_name.slice(8));
  if (version <= current) return null;
  const asset = data.assets.find(a => a.name === "Quercus-win64.zip");
  if (!asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest) || asset.size <= 0 || asset.size > 800e6)
    throw Error("Paquete sin verificación válida");
  return { version, size: asset.size, digest: asset.digest,
    url: "https://github.com/" + repo + "/releases/download/" + data.tag_name + "/" + asset.name };
}
async function verify(target, info) {
  if (fs.statSync(target).size !== info.size) throw Error("Tamaño incorrecto");
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(target)) hash.update(chunk);
  if ("sha256:" + hash.digest("hex") !== info.digest) throw Error("Descarga dañada");
}
async function check(request = fetch) {
  fs.mkdirSync(dir, { recursive: true });
  const response = await request("https://api.github.com/repos/" + repo + "/releases/latest",
    { signal: AbortSignal.timeout(12000), redirect: "error", headers: { "User-Agent": "Quercus-Desktop" } });
  if (response.status === 404) return "Todavía no hay versiones publicadas.";
  if (!response.ok) throw Error("GitHub " + response.status);
  const info = release(await response.json(), get("active.json")?.version || get("base.json") || 0);
  if (!info) return "Quercus está actualizado.";
  if (get("failed.json") === info.version) return "La última versión falló. Se mantiene la anterior.";
  const target = file(info.version + ".zip");
  const pending = get("pending.json");
  if (!fs.existsSync(target) || pending?.digest !== info.digest) {
    const download = await request(info.url, { signal: AbortSignal.timeout(600000) });
    if (!download.ok) throw Error("Descarga " + download.status);
    await pipeline(download.body, fs.createWriteStream(target + ".part"));
    await verify(target + ".part", info);
    fs.renameSync(target + ".part", target);
    save("pending.json", info);
    if (Number.isSafeInteger(pending?.version) && pending.version !== info.version)
      fs.rmSync(file(pending.version + ".zip"), { force: true });
  }
  return "Versión " + info.version + " lista. Cerrá la caja y reiniciá Quercus para instalarla.";
}
function run(program, args, input) {
  return execFileSync(program, args, { input: input || "", encoding: "utf8", windowsHide: true,
    timeout: 600000, env: { ...process.env, PGCLIENTENCODING: "UTF8", PGCONNECT_TIMEOUT: "5" } }).trim();
}
function database() {
  const env = fs.readFileSync(path.join(root, "resources/app/.env"), "utf8").replace(/^\uFEFF/, "");
  const match = env.match(/^DATABASE_URL="?postgresql:\/\/quercus@127\.0\.0\.1:(55432)\/quercus"?\s*$/m);
  if (!match) throw Error("Revisar conexión local");
  const bin = name => path.join(root, "postgres/bin", name + ".exe");
  const args = ["-h", "127.0.0.1", "-p", match[1], "-U", "quercus", "-d", "quercus", "-w"];
  const sql = input => run(bin("psql"), [...args, "-XAtq", "-v", "ON_ERROR_STOP=1"], input);
  return {
    closed: () => sql("SELECT NOT EXISTS (SELECT 1 FROM \"CashShift\" WHERE status='OPEN') AND to_regclass('public.\"ProductAlternateSupplier\"') IS NOT NULL;") === "t",
    backup() {
      const folder = path.join(process.env.LOCALAPPDATA, "Quercus", "backups");
      fs.mkdirSync(folder, { recursive: true });
      const dump = path.join(folder, "pre-update-" + Date.now() + ".backup");
      run(bin("pg_dump"), [...args, "-Fc", "-f", dump]);
      run(bin("pg_restore"), ["-l", dump]);
    },
    migrate(folder) { sql(migrationSQL(folder)); }
  };
}
function migrationSQL(folder) {
  const commands = ["BEGIN;", "SET LOCAL lock_timeout = '5s';",
    'LOCK TABLE "CashShift" IN EXCLUSIVE MODE;',
    "DO $$ BEGIN IF EXISTS (SELECT FROM \"CashShift\" WHERE status='OPEN') THEN RAISE EXCEPTION 'Caja abierta'; END IF; END $$;",
    'CREATE TABLE IF NOT EXISTS quercus_updates (id text PRIMARY KEY, checksum text NOT NULL);'];
  for (const id of fs.readdirSync(folder).sort()) {
    if (!/^\d{14}_\w+$/.test(id)) throw Error("Migración inválida");
    const sql = fs.readFileSync(path.join(folder, id, "migration.sql"), "utf8").replace(/\r\n/g, "\n");
    const hash = crypto.createHash("sha256").update(sql).digest("hex");
    commands.push("DO $$ BEGIN IF EXISTS (SELECT FROM quercus_updates WHERE id='" + id + "' AND checksum<>'" + hash + "') THEN RAISE EXCEPTION 'Migración modificada'; END IF; END $$;",
      "SELECT NOT EXISTS (SELECT FROM quercus_updates WHERE id='" + id + "') AS apply \\gset",
      "\\if :apply", sql, "INSERT INTO quercus_updates VALUES ('" + id + "','" + hash + "');", "\\endif");
  }
  return commands.concat("COMMIT;").join("\n") + "\n";
}

function launch(version, trial = false) {
  const exe = path.join(version ? file(String(version)) : root, "Quercus.exe");
  const env = { ...process.env, QUERCUS_HOME: root, QUERCUS_TRIAL: trial ? String(version) : "" };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe, [], { cwd: path.dirname(exe), env, detached: true, stdio: "ignore" });
  child.on("error", error => log(error.message));
  child.unref();
  return child;
}
function extract(info) {
  const next = file(String(info.version));
  if (!Number.isSafeInteger(info.version) || info.version < 1) throw Error("Versión inválida");
  if (fs.existsSync(next)) throw Error("Directorio de versión ocupado");
  fs.mkdirSync(next);
  run(path.join(process.env.SystemRoot, "System32/tar.exe"), ["-xf", file(info.version + ".zip"), "-C", next]);
  for (const name of ["Quercus.exe", "resources/app.asar", "resources/app/server.js", "migrations"])
    if (!fs.existsSync(path.join(next, name))) throw Error("Paquete incompleto");
  if (fs.existsSync(path.join(next, "resources/app/.env"))) throw Error("Paquete con configuración privada");
  return path.join(next, "migrations");
}
async function trialStart(version) {
  const child = launch(version, true);
  for (let i = 0; i < 1000; i++) {
    await sleep(100);
    if (get("active.json")?.version === version) return;
    if (child.exitCode !== null || child.signalCode || !child.pid) break;
  }
  if (child.exitCode === null && child.pid) {
    run(path.join(process.env.SystemRoot, "System32/taskkill.exe"), ["/PID", String(child.pid), "/T", "/F"]);
  }
  throw Error("Falló el arranque de prueba");
}
async function apply(info, db, unpack = extract, trial = trialStart) {
  if (!db.closed()) return false;
  await verify(file(info.version + ".zip"), info);
  db.backup();
  db.migrate(unpack(info));
  await trial(info.version);
  return true;
}
async function start() {
  fs.mkdirSync(dir, { recursive: true });
  const active = get("active.json");
  const current = active?.version || 0;
  const info = get("pending.json");
  if (info?.version > (current || get("base.json") || 0) && get("failed.json") !== info.version) {
    try {
      if (await apply(info, database())) {
        log("Instalada " + info.version);
        fs.unlinkSync(file(info.version + ".zip"));
        // Keep the original installation and one previous successful version.
        const old = active?.previous;
        if (Number.isSafeInteger(old) && old > 0 && old < current) {
          const candidate = file(String(old));
          if (fs.existsSync(candidate) && !fs.lstatSync(candidate).isSymbolicLink()
              && fs.realpathSync(candidate) === path.join(fs.realpathSync(dir), String(old))
              && fs.existsSync(path.join(candidate, "resources/app.asar"))) {
            fs.rmSync(candidate, { recursive: true });
          }
        }
        return;
      }
      log("Pendiente por caja abierta o esquema anterior");
    } catch (error) {
      log(error.message);
      if (get("active.json")?.version === info.version) return;
      if (fs.existsSync(file(String(info.version)))) save("failed.json", info.version);
      else fs.rmSync(file(info.version + ".zip"), { force: true });
    }
  }
  launch(current);
  if (!current && !get("base.json")) await check().then(log).catch(error => log(error.message));
}
function confirm() {
  if (process.env.QUERCUS_TRIAL) save("active.json", {
    version: Number(process.env.QUERCUS_TRIAL), previous: get("active.json")?.version || 0
  });
}
module.exports = { check, release, verify, apply, migrationSQL, confirm, start };
if (require.main === module) {
  // Serialize double clicks and never migrate while the LAN server is running.
  const net = require("node:net");
  const lock = net.createServer();
  lock.on("error", error => {
    log(error.message);
    if (error.code !== "EADDRINUSE") process.exitCode = 1;
  });
  lock.listen("\\\\.\\pipe\\quercus-update-" + crypto.createHash("sha256").update(root).digest("hex"), () => {
    const probe = net.createServer();
    probe.on("error", () => { lock.close(); launch(get("active.json")?.version || 0); });
    probe.listen(3210, "127.0.0.1", () => probe.close(async () => {
      try { await start(); await sleep(2500); }
      catch (error) { log(error.message); process.exitCode = 1; }
      finally { lock.close(); }
    }));
  });
}
