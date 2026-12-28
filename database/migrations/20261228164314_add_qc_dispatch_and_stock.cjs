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
  await knex.schema.createTable("qc_checks", (table) => {
    table.increments("qcCheckId");
    tenantColumn(table);
    offlineColumns(knex, table);
    table.integer("batchId").unsigned().notNullable();
    table.integer("decidedById").unsigned().notNullable();
    table.json("results").notNullable();
    table.enum("decision", ["released", "rejected"]).notNullable();
    sameTenant(table, "batchId", "batches");
    sameTenant(table, "decidedById", "users", "userId");
  });

  await knex.schema.createTable("customers", (table) => {
    table.increments("customerId");
    tenantColumn(table);
    table.string("customerName", 150).notNullable();
    table.string("phone", 20);
    table.enum("type", ["distributor", "retailer", "consumer"]).notNullable();
    table.unique(["tenantId", "customerId"]);
  });

  await knex.schema.createTable("dispatches", (table) => {
    table.increments("dispatchId");
    tenantColumn(table);
    offlineColumns(knex, table);
    table.integer("customerId").unsigned().notNullable();
    table.integer("userId").unsigned().notNullable();
    table.unique(["tenantId", "dispatchId"]);
    sameTenant(table, "customerId", "customers");
    sameTenant(table, "userId", "users");
  });

  await knex.schema.createTable("dispatch_lines", (table) => {
    table.increments("dispatchLineId");
    tenantColumn(table);
    table.integer("dispatchId").unsigned().notNullable();
    table.integer("batchId").unsigned().notNullable();
    table.decimal("quantityBase", 14, 3).notNullable();
    sameTenant(table, "dispatchId", "dispatches");
    sameTenant(table, "batchId", "batches");
    table.check("?? > 0", ["quantityBase"], "dispatch_lines_quantity_check");
  });

  await knex.schema.createTable("stock_movements", (table) => {
    table.increments("movementId");
    tenantColumn(table);
    offlineColumns(knex, table);
    table.integer("batchId").unsigned();
    table.integer("materialLotId").unsigned();
    table.integer("userId").unsigned().notNullable();
    table
      .enum("type", [
        "received",
        "consumed",
        "produced",
        "sold",
        "damaged",
        "sampled",
        "returned",
      ])
      .notNullable();
    table.decimal("quantityBase", 14, 3).notNullable(); // + in, - out
    sameTenant(table, "batchId", "batches");
    sameTenant(table, "materialLotId", "material_lots");
    sameTenant(table, "userId", "users");
    table.check(
      "(?? is null) <> (?? is null)",
      ["batchId", "materialLotId"],
      "stock_movements_item_check",
    );
    table.check("?? <> 0", ["quantityBase"], "stock_movements_quantity_check");
  });
};

exports.down = async function (knex) {
  for (const name of [
    "stock_movements",
    "dispatch_lines",
    "dispatches",
    "customers",
    "qc_checks",
  ]) {
    await knex.schema.dropTableIfExists(name);
  }
};
