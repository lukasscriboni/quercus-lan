const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "quercus-test-"));
process.env.QUERCUS_HOME = tmp;
const { check, release, apply, migrationSQL, confirm } = require("../electron/update.cjs");
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const data = "paquete";
const asset = { name: "Quercus-win64.zip", size: data.length, digest: "sha256:" + crypto.createHash("sha256").update(data).digest("hex") };
const metadata = { tag_name: "quercus-12", assets: [asset] };
const info = release(metadata, 1);
const file = name => path.join(tmp, "updates", name);
const request = async url => url.includes("api.github.com") ? Response.json(metadata) : new Response(data);

test("ignora pruebas y versiones anteriores", () => {
  assert.equal(info.version, 12);
  assert.equal(release(metadata, 12), null);
  assert.equal(release({ ...metadata, prerelease: true }, 0), null);
  assert.throws(() => release({ ...metadata, assets: [] }, 0));
});
test("descarga dañada no queda pendiente", async () => {
  await assert.rejects(check(async url => url.includes("api.github.com") ? Response.json(metadata) : new Response("basuraa")), /dañada/);
  assert.ok(!fs.existsSync(file("pending.json")));
});
test("descarga verificada y corte posterior sin perder el paquete", async () => {
  await check(request);
  await assert.rejects(check(async () => { throw Error("offline"); }), /offline/);
  assert.equal(fs.readFileSync(file("12.zip"), "utf8"), data);
});
test("caja abierta impide cualquier cambio", async () => {
  assert.equal(await apply(info, { closed: () => false }), false);
});
test("si falla el respaldo no migra", async () => {
  await assert.rejects(apply(info, { closed: () => true, backup() { throw Error("backup"); } }), /backup/);
});
test("si falla la versión conserva la anterior y si arranca confirma", async () => {
  const steps = [];
  const db = { closed: () => true, backup: () => steps.push("backup"), migrate: () => steps.push("sql") };
  process.env.QUERCUS_TRIAL = "8";
  confirm();
  await assert.rejects(apply(info, db, () => tmp, () => { throw Error("inicio"); }), /inicio/);
  assert.equal(JSON.parse(fs.readFileSync(file("active.json"))).version, 8);
  assert.deepEqual(steps, ["backup", "sql"]);
  await apply(info, db, () => tmp, version => { process.env.QUERCUS_TRIAL = String(version); confirm(); });
  assert.equal(JSON.parse(fs.readFileSync(file("active.json"))).version, 12);
});
test("migraciones dentro de una transacción con control de caja y duplicados", () => {
  const folder = path.join(tmp, "sql");
  const name = path.join(folder, "20261224000000_prueba");
  fs.mkdirSync(name, { recursive: true });
  fs.writeFileSync(path.join(name, "migration.sql"), "SELECT 1;");
  const sql = migrationSQL(folder);
  assert.match(sql, /^BEGIN;[\s\S]+LOCK TABLE[\s\S]+Caja abierta[\s\S]+\\if :apply[\s\S]+SELECT 1;[\s\S]+COMMIT;\n$/);
});
