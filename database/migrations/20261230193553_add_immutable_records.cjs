// Records become insert-only. Corrections, completion, recall and anchor
// progress are all new rows.

const tenantColumn = (table) =>
  table
    .integer("tenantId")
    .unsigned()
    .notNullable()
    .references("tenantId")
    .inTable("tenants");

const sameTenant = (table, column, parent, parentColumn = column) =>
  table
    .foreign(["tenantId", column])
    .references(["tenantId", parentColumn])
    .inTable(parent);

const offlineColumns = (knex, table) => {
  table.uuid("clientUuid").notNullable().unique();
  table.dateTime("occurredAt").notNullable();
  table.dateTime("syncedAt").notNullable().defaultTo(knex.fn.now());
};

const enumSql = (table, column, values) =>
  `ALTER TABLE ${table} MODIFY ${column} ENUM(${values
    .map((v) => `'${v}'`)
    .join(",")}) NOT NULL`;

const ENTITY_TYPES = [
  "product",
  "batch",
  "batch_completion",
  "stage_log",
  "qc_check",
  "batch_input",
  "material_lot",
  "dispatch",
  "dispatch_line",
  "stock_movement",
];
const LEAF_TYPES = [
  "stage_log",
  "edit",
  "qc_check",
  "batch_input",
  "dispatch",
  "product",
  "batch",
  "batch_completion",
  "batch_recall",
];

// current value = the latest correction of a field, otherwise the original
const latest = (alias, type, idColumn, field) =>
  `LEFT JOIN edit_log ${alias} ON ${alias}.editId = (SELECT MAX(x.editId) FROM edit_log x
     WHERE x.tenantId = ${
       idColumn.split(".")[0]
     }.tenantId AND x.entityType = '${type}'
       AND x.entityId = ${idColumn} AND x.field = '${field}')`;
const pick = (alias, original, name, cast) =>
  `IF(${alias}.editId IS NULL, ${original}, ${
    cast ? `CAST(${alias}.newValue AS ${cast})` : `${alias}.newValue`
  }) AS ${name}`;

function view(
  name,
  from,
  idColumn,
  type,
  kept,
  fields,
  extraJoins = "",
  extra = [],
) {
  const joins = fields
    .map(([f], i) => latest(`e${i}`, type, idColumn, f))
    .join("\n");
  const columns = [
    ...kept,
    ...fields.map(([f, cast], i) =>
      pick(`e${i}`, `${idColumn.split(".")[0]}.${f}`, f, cast),
    ),
    ...extra,
  ];
  return `CREATE VIEW ${name} AS SELECT ${columns.join(
    ",\n",
  )} FROM ${from}\n${joins}\n${extraJoins}`;
}

exports.up = async function (knex) {
  // these columns are being removed, so refuse to run over real data
  for (const name of ["batches", "material_lots", "merkle_anchors"]) {
    const [{ total }] = await knex(name).count({ total: "*" });
    if (Number(total) > 0)
      throw new Error(`${name} has rows; move that data first`);
  }

  await knex.raw("ALTER TABLE batches DROP CONSTRAINT batches_wastage_check");
  await knex.schema.alterTable("batches", (table) => {
    table.dropColumns("status", "actualYield", "wastageReason");
  });
  await knex.schema.alterTable("material_lots", (table) =>
    table.dropColumn("status"),
  );

  await knex.schema.createTable("batch_completions", (table) => {
    table.increments("completionId");
    tenantColumn(table);
    offlineColumns(knex, table);
    table.integer("batchId").unsigned().notNullable().unique(); // done only once
    table.integer("completedById").unsigned().notNullable();
    table.decimal("actualYield", 14, 3).notNullable();
    table.string("wastageReason");
    sameTenant(table, "batchId", "batches");
    sameTenant(table, "completedById", "users", "userId");
  });

  await knex.schema.createTable("batch_recalls", (table) => {
    table.increments("recallId");
    tenantColumn(table);
    offlineColumns(knex, table);
    table.integer("batchId").unsigned().notNullable().unique();
    table.integer("recalledById").unsigned().notNullable();
    table.string("reason", 500).notNullable();
    sameTenant(table, "batchId", "batches");
    sameTenant(table, "recalledById", "users", "userId");
  });

  await knex.schema.createTable("material_lot_checks", (table) => {
    table.increments("lotCheckId");
    tenantColumn(table);
    offlineColumns(knex, table);
    table.integer("materialLotId").unsigned().notNullable();
    table.integer("decidedById").unsigned().notNullable();
    table.enum("decision", ["released", "rejected"]).notNullable();
    sameTenant(table, "materialLotId", "material_lots");
    sameTenant(table, "decidedById", "users", "userId");
  });

  // edit_log is the single record of corrections
  await knex.raw(enumSql("edit_log", "entityType", ENTITY_TYPES));
  await knex.schema.alterTable("edit_log", (table) => {
    table.string("reason", 500).notNullable();
  });
  await knex.raw(
    "ALTER TABLE edit_log ADD CONSTRAINT edit_log_reason_check CHECK (CHAR_LENGTH(TRIM(reason)) > 0)",
  );

  await knex.schema.alterTable("merkle_anchors", (table) => {
    table.dropUnique(["tenantId", "periodLabel"]); // a failed night can be retried
    table.dropColumns("txHash", "blockNumber", "status", "anchoredAt");
    table.dateTime("createdAt").notNullable().defaultTo(knex.fn.now());
    table.index(["tenantId", "periodLabel"]);
  });

  await knex.schema.createTable("anchor_events", (table) => {
    table.increments("eventId");
    tenantColumn(table);
    table.integer("anchorId").unsigned().notNullable();
    table.enum("event", ["sent", "confirmed", "failed"]).notNullable();
    table.string("txHash", 66);
    table.integer("blockNumber").unsigned();
    table.string("message", 500);
    table.dateTime("createdAt").notNullable().defaultTo(knex.fn.now());
    sameTenant(table, "anchorId", "merkle_anchors");
  });

  await knex.raw(enumSql("merkle_leaves", "sourceType", LEAF_TYPES));
  await knex.schema.alterTable("merkle_leaves", (table) => {
    table.unique(["anchorId", "sourceType", "sourceId"]);
    table.dropUnique(["sourceType", "sourceId"]);
  });

  await knex.raw(
    view(
      "v_products",
      "products p",
      "p.productId",
      "product",
      ["p.productId", "p.tenantId", "p.createdAt"],
      [
        ["categoryId", "UNSIGNED"],
        ["baseUnitId", "UNSIGNED"],
        ["productName"],
        ["size"],
        ["allergyInfo"],
        ["nafdacNumber"],
        ["tags"],
        ["isActive", "UNSIGNED"],
      ],
    ),
  );

  await knex.raw(
    view(
      "v_batches",
      "batches b",
      "b.batchId",
      "batch",
      [
        "b.batchId",
        "b.tenantId",
        "b.clientUuid",
        "b.productId",
        "b.createdById",
        "b.batchNumber",
        "b.qrCodeHash",
        "b.expectedYield",
        "b.occurredAt",
        "b.syncedAt",
      ],
      [
        ["manufactureDate", "DATE"],
        ["expiryDate", "DATE"],
      ],
      `LEFT JOIN batch_completions c ON c.batchId = b.batchId
     ${latest("cy", "batch_completion", "c.completionId", "actualYield")}
     ${latest("cw", "batch_completion", "c.completionId", "wastageReason")}
     LEFT JOIN batch_recalls r ON r.batchId = b.batchId
     LEFT JOIN qc_checks q ON q.qcCheckId =
       (SELECT MAX(y.qcCheckId) FROM qc_checks y WHERE y.batchId = b.batchId)
     ${latest("qd", "qc_check", "q.qcCheckId", "decision")}`,
      [
        "c.occurredAt AS completedAt",
        pick("cy", "c.actualYield", "actualYield", "DECIMAL(14,3)"),
        pick("cw", "c.wastageReason", "wastageReason"),
        `CASE WHEN r.recallId IS NOT NULL THEN 'recalled'
            WHEN q.qcCheckId IS NULL THEN 'quarantined'
            ELSE IF(qd.editId IS NULL, q.decision, qd.newValue) END AS status`,
      ],
    ),
  );
};

exports.down = async function (knex) {
  await knex.raw("DROP VIEW IF EXISTS v_batches");
  await knex.raw("DROP VIEW IF EXISTS v_products");

  // fails if rows use the new types, so history is never silently lost
  await knex.schema
    .alterTable("merkle_leaves", (table) => {
      table.unique(["sourceType", "sourceId"]);
      table.dropUnique(["anchorId", "sourceType", "sourceId"]);
    })
    .catch(async () => {
      // the anchor foreign key needs its own index before the unique one can go
      await knex.raw(
        "ALTER TABLE merkle_leaves ADD INDEX merkle_leaves_anchor (tenantId, anchorId)",
      );
      await knex.raw(
        "ALTER TABLE merkle_leaves DROP INDEX merkle_leaves_anchorid_sourcetype_sourceid_unique",
      );
    });
  await knex.raw(
    enumSql("merkle_leaves", "sourceType", [
      "stage_log",
      "edit",
      "qc_check",
      "dispatch",
      "batch_input",
    ]),
  );
  await knex.schema.dropTableIfExists("anchor_events");
  await knex.schema.alterTable("merkle_anchors", (table) => {
    table.unique(["tenantId", "periodLabel"]);
    table.dropIndex(["tenantId", "periodLabel"]);
    table.dropColumn("createdAt");
    table.string("txHash", 66);
    table.integer("blockNumber").unsigned();
    table
      .enum("status", ["pending", "confirmed", "failed"])
      .notNullable()
      .defaultTo("pending");
    table.dateTime("anchoredAt");
  });
  await knex.raw("ALTER TABLE edit_log DROP CONSTRAINT edit_log_reason_check");
  await knex.schema.alterTable("edit_log", (table) =>
    table.dropColumn("reason"),
  );
  await knex.raw(enumSql("edit_log", "entityType", ["product", "batch"]));
  for (const name of [
    "material_lot_checks",
    "batch_recalls",
    "batch_completions",
  ]) {
    await knex.schema.dropTableIfExists(name);
  }
  await knex.schema.alterTable("material_lots", (table) => {
    table
      .enum("status", ["quarantined", "released", "rejected"])
      .notNullable()
      .defaultTo("quarantined");
  });
  await knex.schema.alterTable("batches", (table) => {
    table.decimal("actualYield", 14, 3);
    table.string("wastageReason");
    table
      .enum("status", ["quarantined", "released", "rejected", "recalled"])
      .notNullable()
      .defaultTo("quarantined");
  });
  await knex.raw(
    "ALTER TABLE batches ADD CONSTRAINT batches_wastage_check CHECK (actualYield IS NULL OR actualYield >= expectedYield OR wastageReason IS NOT NULL)",
  );
};
