const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const dist = "dist-electron/win-unpacked";
const migrations = path.join(dist, "migrations");
fs.mkdirSync(migrations);
const baseline = "20261124120000_product_planning_controls";
const approved = require("./compatible-migrations.json");
for (const name of fs.readdirSync("prisma/migrations")) {
  if (name === "migration_lock.toml" || name <= baseline) continue;
  if (!approved.includes(name)) throw Error("Falta revisar compatibilidad con la versión anterior: " + name);
  fs.cpSync(path.join("prisma/migrations", name), path.join(migrations, name), { recursive: true });
}
for (const name of fs.readdirSync(dist, { recursive: true })) {
  if (/^\.env($|\.)|\.backup$|\.pem$|\.key$|\.dump$|^postgres-data$/i.test(path.basename(name)))
    throw Error("Archivo privado en la distribución: " + name);
}
for (const name of ["Quercus.exe", "resources/app.asar", "resources/app/server.js"]) {
  if (!fs.existsSync(path.join(dist, name))) throw Error("Falta " + name);
}
function zip(folder, name) {
  execFileSync("tar.exe", ["-a", "-cf", path.resolve(name), "-C", folder, "."], { stdio: "inherit" });
}
zip(dist, "Quercus-win64.zip");
const activation = "dist-electron/activation";
fs.mkdirSync(activation);
for (const name of ["update.cjs", "primary-installer/Abrir-Quercus.cmd", "primary-installer/Activar-actualizaciones.cmd"])
  fs.copyFileSync(path.join("electron", name), path.join(activation, path.basename(name)));
zip(activation, "Activar-Quercus.zip");

if (process.env.GITHUB_ACTIONS === "true") {
  const installer = "electron/primary-installer";
  const pg = process.env.PGROOT || path.dirname(process.env.PGBIN || "");
  const { migrationSQL } = require("../electron/update.cjs");
  const initial = fs.readdirSync("prisma/migrations").sort()
    .filter(name => name <= baseline && /^\d{14}_/.test(name))
    .map(name => fs.readFileSync(path.join("prisma/migrations", name, "migration.sql"), "utf8"))
    .join("\n");
  fs.mkdirSync(path.join(dist, "setup"));
  fs.mkdirSync(path.join(dist, "updates"));
  fs.writeFileSync(path.join(dist, "updates/base.json"), process.env.GITHUB_RUN_NUMBER);
  fs.writeFileSync(path.join(dist, "setup/initial.sql"), "BEGIN;\n" + initial + "\nCOMMIT;\n" + migrationSQL(migrations));
  for (const name of ["initialize.js", "Configurar-Entorno.ps1", "Configurar-Inicio-Silencioso.ps1", "Configurar-Red-Local.ps1"])
    fs.copyFileSync(path.join(installer, name), path.join(dist, "setup", name));
  fs.copyFileSync("electron/update.cjs", path.join(dist, "update.cjs"));
  fs.copyFileSync(path.join(installer, "Abrir-Quercus.cmd"), path.join(dist, "Abrir-Quercus.cmd"));
  if (!path.isAbsolute(pg) || !fs.existsSync(path.join(pg, "bin/initdb.exe"))) throw Error("PostgreSQL no disponible");
  for (const name of ["bin", "lib", "share", "doc"]) {
    if (fs.existsSync(path.join(pg, name))) fs.cpSync(path.join(pg, name), path.join(dist, "postgres", name), { recursive: true });
  }
  zip(dist, path.join(installer, "payload.zip"));
}
