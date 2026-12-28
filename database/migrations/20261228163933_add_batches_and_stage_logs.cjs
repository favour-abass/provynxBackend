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

// when it happened on the device, and when the server received it
const offlineColumns = (knex, table) => {
  table.uuid("clientUuid").notNullable().unique();
  table.dateTime("occurredAt").notNullable();
  table.dateTime("syncedAt").notNullable().defaultTo(knex.fn.now());
};

exports.up = async function (knex) {
  await knex.schema.createTable("batches", (table) => {
    table.increments("batchId");
    tenantColumn(table);
    offlineColumns(knex, table);
    table.integer("productId").unsigned().notNullable();
    table.integer("createdById").unsigned().notNullable();
    table.string("batchNumber", 50).notNullable();
    table.string("qrCodeHash", 64).notNullable().unique();
    table.date("manufactureDate").notNullable();
    table.date("expiryDate").notNullable();
    table.decimal("expectedYield", 14, 3).notNullable();
    table.decimal("actualYield", 14, 3);
    table.string("wastageReason");
    table
      .enum("status", ["quarantined", "released", "rejected", "recalled"])
      .notNullable()
      .defaultTo("quarantined");
    table.unique(["tenantId", "batchNumber"]);
    table.unique(["tenantId", "batchId"]);
    sameTenant(table, "productId", "products");
    sameTenant(table, "createdById", "users", "userId");
    table.check(
      "?? > ??",
      ["expiryDate", "manufactureDate"],
      "batches_dates_check",
    );
    table.check(
      "?? is null or ?? >= ?? or ?? is not null",
      ["actualYield", "actualYield", "expectedYield", "wastageReason"],
      "batches_wastage_check",
    );
  });

  await knex.schema.createTable("batch_inputs", (table) => {
    table.increments("batchInputId");
    tenantColumn(table);
    offlineColumns(knex, table);
    table.integer("batchId").unsigned().notNullable();
    table.integer("materialLotId").unsigned().notNullable();
    table.decimal("quantityBase", 14, 3).notNullable();
    sameTenant(table, "batchId", "batches");
    sameTenant(table, "materialLotId", "material_lots");
    table.check("?? > 0", ["quantityBase"], "batch_inputs_quantity_check");
  });

  await knex.schema.createTable("batch_stage_logs", (table) => {
    table.increments("stageLogId");
    tenantColumn(table);
    offlineColumns(knex, table);
    table.integer("batchId").unsigned().notNullable();
    table.integer("stageId").unsigned().notNullable();
    table.integer("userId").unsigned().notNullable();
    table.json("payloadData").notNullable();
    sameTenant(table, "batchId", "batches");
    sameTenant(table, "stageId", "stages");
    sameTenant(table, "userId", "users");
  });
};

exports.down = async function (knex) {
  for (const name of ["batch_stage_logs", "batch_inputs", "batches"]) {
    await knex.schema.dropTableIfExists(name);
  }
};
