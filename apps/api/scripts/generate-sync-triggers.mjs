// Genera el SQL de los triggers del registro de cambios (`SyncChange`) del modo offline, a partir de
// prisma/schema.prisma. Es la EXCEPCIÓN documentada a la regla de "no escribir SQL de migración a mano":
// el SQL no se escribe a mano, sale de acá (ver la skill mangiar-offline).
//
//   Generar una migración nueva (después de agregar/cambiar modelos con datos de un restaurante):
//     node scripts/generate-sync-triggers.mjs --out prisma/migrations/<timestamp>_sync_triggers/migration.sql
//   Verificar que una base tenga todos los triggers:
//     DATABASE_URL=... node scripts/generate-sync-triggers.mjs --check
//
// Diseño:
// - Un trigger POR SENTENCIA (no por fila) con tablas de transición: un createMany de mil filas
//   cuesta un solo INSERT en SyncChange.
// - Las tablas hijas sin restaurantId resuelven el restaurante uniendo con el padre (camino más corto
//   por claves obligatorias). En un borrado en cascada el padre ya no existe y la fila hija no se
//   registra: no hace falta, porque el borrado del padre sí queda registrado y la copia local borra en
//   cascada igual (mismas FKs).
// - Un único trigger sobre SyncChange hace pg_notify('mangiar_sync', restaurantId) por restaurante
//   (Postgres además junta avisos repetidos dentro de una misma transacción).
// - Todo es idempotente (CREATE OR REPLACE / DROP TRIGGER IF EXISTS): cada migración generada
//   reinstala todos los triggers.
// Igual que Prisma: DATABASE_URL sale del .env de apps/api si no viene en el entorno.
import { config as loadEnv } from "dotenv";
loadEnv({ quiet: true });
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schema = readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");

/** Tablas que NO van al registro, con el porqué. Cualquier otro modelo nuevo entra solo. */
const EXCLUDED = {
  SyncChange: "es el propio registro",
  SyncLog: "modelo viejo sin uso",
  PasswordResetToken: "tokens de seguridad: nunca salen de la nube",
  RegistrationInvite: "invitaciones: solo existen en la nube",
  ReservedSlug: "global, no es de un restaurante",
};

const NOTIFY_CHANNEL = "mangiar_sync";

/**
 * Tablas con trigger (sus cambios quedan en el registro) pero que NUNCA viajan a la PC del local ni
 * vuelven a la nube desde ella: tienen secretos (decisión D3 de mangiar-offline). `sync_tables()` las
 * devuelve con `syncable = false`.
 */
const NOT_SYNCABLE = {
  FiscalConfiguration: "certificado y clave privada de AFIP: no bajan a la PC (en offline no se factura)",
};

function parseModels(source) {
  const models = new Map();
  for (const [, name, body] of source.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    const fields = new Map();
    const relations = [];
    for (const rawLine of body.split("\n")) {
      const line = rawLine.trim();
      if (!line || line.startsWith("//") || line.startsWith("@@")) continue;
      const match = line.match(/^(\w+)\s+(\w+)(\[\])?(\?)?/);
      if (!match) continue;
      const [, field, type, isList, optional] = match;
      fields.set(field, { type, optional: Boolean(optional), list: Boolean(isList) });
      const rel = line.match(/@relation\((?:"[^"]*",\s*)?fields:\s*\[(\w+)\],\s*references:\s*\[(\w+)\]/);
      if (rel) relations.push({ field, target: type, fkField: rel[1], references: rel[2] });
    }
    const idField = [...body.matchAll(/^\s+(\w+)\s+\w+[^\n]*@id\b/gm)][0]?.[1];
    models.set(name, { name, fields, relations, idField });
  }
  return models;
}

/**
 * Camino desde `model` hasta una tabla con `restaurantId`: lista de saltos {fkField, target}.
 * BFS que prefiere claves obligatorias; si solo hay opcionales, usa una (las filas con null no se registran).
 */
function resolveRestaurantPath(models, start) {
  const startModel = models.get(start);
  if (start === "Restaurant") return { kind: "self" };
  if (startModel.fields.has("restaurantId")) return { kind: "direct" };

  for (const allowOptional of [false, true]) {
    const queue = [{ model: start, hops: [] }];
    const seen = new Set([start]);
    while (queue.length > 0) {
      const { model, hops } = queue.shift();
      const current = models.get(model);
      for (const rel of current.relations) {
        const fk = current.fields.get(rel.fkField);
        if (!allowOptional && fk?.optional) continue;
        if (seen.has(rel.target) || rel.references !== "id") continue;
        const nextHops = [...hops, { fkField: rel.fkField, target: rel.target }];
        const target = models.get(rel.target);
        if (rel.target === "Restaurant") return { kind: "join", hops: nextHops, restaurantIsTarget: true };
        if (target.fields.has("restaurantId")) return { kind: "join", hops: nextHops, restaurantIsTarget: false };
        seen.add(rel.target);
        queue.push({ model: rel.target, hops: nextHops });
      }
    }
  }
  return null;
}

const q = (identifier) => `"${identifier.replace(/"/g, '""')}"`;

/** SELECT que produce (restaurantId, rowId) para las filas de la tabla de transición `source`. */
function selectFor(model, resolution, source, op) {
  const id = model.idField;
  const opExpr = op === "D" ? "'D'" : "CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END";
  const insert = `INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")`;
  if (resolution.kind === "self") {
    return `${insert}\n    SELECT t.${q(id)}, '${model.name}', t.${q(id)}, ${opExpr} FROM ${source} t;`;
  }
  if (resolution.kind === "direct") {
    return `${insert}\n    SELECT t."restaurantId", '${model.name}', t.${q(id)}, ${opExpr} FROM ${source} t WHERE t."restaurantId" IS NOT NULL;`;
  }
  const joins = [];
  let prev = "t";
  resolution.hops.forEach((hop, index) => {
    const alias = `p${index}`;
    joins.push(`JOIN ${q(hop.target)} ${alias} ON ${alias}."id" = ${prev}.${q(hop.fkField)}`);
    prev = alias;
  });
  const restaurantExpr = resolution.restaurantIsTarget ? `${prev}."id"` : `${prev}."restaurantId"`;
  return `${insert}\n    SELECT ${restaurantExpr}, '${model.name}', t.${q(id)}, ${opExpr} FROM ${source} t\n    ${joins.join("\n    ")}\n    WHERE ${restaurantExpr} IS NOT NULL;`;
}

function buildPlan(models) {
  const tracked = [];
  const skipped = [];
  for (const model of models.values()) {
    if (EXCLUDED[model.name]) {
      skipped.push(`${model.name} (${EXCLUDED[model.name]})`);
      continue;
    }
    const resolution = resolveRestaurantPath(models, model.name);
    if (!resolution) {
      skipped.push(`${model.name} (no llega a ningún restaurante)`);
      continue;
    }
    tracked.push({ model, resolution });
  }
  return { tracked, skipped };
}

/** Orden de dependencias (padres primero) entre las tablas registradas, por sus FKs. */
function topoOrder(plan) {
  const names = new Set(plan.tracked.map(({ model }) => model.name));
  const deps = new Map(
    plan.tracked.map(({ model }) => [
      model.name,
      new Set(model.relations.map((rel) => rel.target).filter((target) => target !== model.name && names.has(target))),
    ]),
  );
  const ordered = [];
  const placed = new Set();
  while (ordered.length < names.size) {
    const ready = [...names].filter((name) => !placed.has(name) && [...deps.get(name)].every((dep) => placed.has(dep)));
    if (ready.length === 0) {
      // Ciclo de FKs: no debería pasar con el schema actual. Se agregan igual para no perder tablas.
      const rest = [...names].filter((name) => !placed.has(name)).sort();
      console.warn(`Aviso: ciclo de FKs entre ${rest.join(", ")}; se agregan en orden alfabético.`);
      ordered.push(...rest);
      break;
    }
    for (const name of ready.sort()) {
      ordered.push(name);
      placed.add(name);
    }
  }
  return ordered;
}

/** Cuerpo SQL que devuelve los ids de `model` que pertenecen al restaurante `rid`. */
function scopeQuery(model, resolution) {
  const id = q(model.idField);
  if (resolution.kind === "self") return `SELECT t.${id} FROM ${q(model.name)} t WHERE t.${id} = rid`;
  if (resolution.kind === "direct") return `SELECT t.${id} FROM ${q(model.name)} t WHERE t."restaurantId" = rid`;
  const joins = [];
  let prev = "t";
  resolution.hops.forEach((hop, index) => {
    const alias = `p${index}`;
    joins.push(`JOIN ${q(hop.target)} ${alias} ON ${alias}."id" = ${prev}.${q(hop.fkField)}`);
    prev = alias;
  });
  const restaurantExpr = resolution.restaurantIsTarget ? `${prev}."id"` : `${prev}."restaurantId"`;
  return `SELECT t.${id} FROM ${q(model.name)} t ${joins.join(" ")} WHERE ${restaurantExpr} = rid`;
}

function describe(resolution) {
  if (resolution.kind === "self") return "es el restaurante";
  if (resolution.kind === "direct") return "restaurantId";
  return resolution.hops.map((hop) => `${hop.fkField} → ${hop.target}`).join(" → ");
}

function generateSql(plan) {
  const parts = [
    "-- Generado por apps/api/scripts/generate-sync-triggers.mjs a partir de schema.prisma. NO EDITAR A MANO:",
    "-- para cambiar algo, cambiar el script y generar una migración nueva. Ver la skill mangiar-offline.",
    "--",
    `-- Tablas registradas (${plan.tracked.length}):`,
    ...plan.tracked.map(({ model, resolution }) => `--   ${model.name}: ${describe(resolution)}`),
    "-- Excluidas:",
    ...plan.skipped.map((entry) => `--   ${entry}`),
    "",
    "-- Aviso agrupado por restaurante (la API escucha este canal en la nube).",
    `CREATE OR REPLACE FUNCTION "sync_notify_changes"() RETURNS trigger LANGUAGE plpgsql AS $$`,
    "BEGIN",
    `  PERFORM pg_notify('${NOTIFY_CHANNEL}', r."restaurantId") FROM (SELECT DISTINCT "restaurantId" FROM inserted_changes) r;`,
    "  RETURN NULL;",
    "END $$;",
    `DROP TRIGGER IF EXISTS "sync_notify" ON "SyncChange";`,
    `CREATE TRIGGER "sync_notify" AFTER INSERT ON "SyncChange" REFERENCING NEW TABLE AS inserted_changes FOR EACH STATEMENT EXECUTE FUNCTION "sync_notify_changes"();`,
    "",
  ];
  // Tablas en orden de dependencias, para la copia completa y para aplicar cambios (padres primero).
  const order = topoOrder(plan);
  parts.push(
    "-- Tablas que se sincronizan, en orden de dependencias (padres primero). syncable=false: tiene trigger pero no viaja.",
    `CREATE OR REPLACE FUNCTION "sync_tables"() RETURNS TABLE("position" int, "tableName" text, "syncable" boolean) LANGUAGE sql IMMUTABLE AS $$`,
    `  VALUES ${order
      .map((name, index) => `(${index + 1}, '${name}', ${NOT_SYNCABLE[name] ? "false" : "true"})`)
      .join(",\n         ")}`,
    "$$;",
    "",
  );
  for (const { model, resolution } of plan.tracked) {
    parts.push(
      `CREATE OR REPLACE FUNCTION ${q(`sync_scope_${model.name}`)}(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ ${scopeQuery(model, resolution)} $$;`,
    );
  }
  parts.push("");
  for (const { model, resolution } of plan.tracked) {
    const fn = q(`sync_log_${model.name}`);
    const table = q(model.name);
    parts.push(
      `-- ${model.name}: ${describe(resolution)}`,
      `CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$`,
      "BEGIN",
      "  IF TG_OP = 'DELETE' THEN",
      `    ${selectFor(model, resolution, "old_rows", "D")}`,
      "  ELSE",
      `    ${selectFor(model, resolution, "new_rows", "IU")}`,
      "  END IF;",
      "  RETURN NULL;",
      "END $$;",
      `DROP TRIGGER IF EXISTS "sync_log_ins" ON ${table};`,
      `CREATE TRIGGER "sync_log_ins" AFTER INSERT ON ${table} REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION ${fn}();`,
      `DROP TRIGGER IF EXISTS "sync_log_upd" ON ${table};`,
      `CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON ${table} REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION ${fn}();`,
      `DROP TRIGGER IF EXISTS "sync_log_del" ON ${table};`,
      `CREATE TRIGGER "sync_log_del" AFTER DELETE ON ${table} REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION ${fn}();`,
      "",
    );
  }
  return parts.join("\n");
}

async function check(plan) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("--check necesita DATABASE_URL");
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const { rows } = await client.query(
      `SELECT c.relname AS table, array_agg(t.tgname ORDER BY t.tgname) AS triggers
         FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        WHERE NOT t.tgisinternal AND t.tgname LIKE 'sync_%'
        GROUP BY c.relname`,
    );
    const installed = new Map(rows.map((row) => [row.table, row.triggers]));
    const missing = plan.tracked
      .map(({ model }) => model.name)
      .filter((name) => (installed.get(name) ?? []).length < 3);
    if (!installed.has("SyncChange")) missing.push("SyncChange (sync_notify)");
    if (missing.length > 0) {
      console.error(`Faltan triggers del registro de cambios en: ${missing.join(", ")}`);
      console.error("Generá una migración nueva con: node scripts/generate-sync-triggers.mjs --out <ruta>");
      process.exit(1);
    }
    console.log(`OK: las ${plan.tracked.length} tablas registradas tienen sus triggers.`);
  } finally {
    await client.end();
  }
}

const args = process.argv.slice(2);
const plan = buildPlan(parseModels(schema));
if (args.includes("--check")) {
  await check(plan);
} else {
  const outIndex = args.indexOf("--out");
  const sql = generateSql(plan);
  if (outIndex >= 0 && args[outIndex + 1]) {
    const outPath = path.resolve(root, args[outIndex + 1]);
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, sql);
    console.log(`Triggers generados para ${plan.tracked.length} tablas → ${path.relative(root, outPath)}`);
  } else {
    process.stdout.write(sql);
  }
}
