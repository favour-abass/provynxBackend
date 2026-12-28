// every tenant-owned table gets tenantId
const tenantColumn = (table) =>
  table
    .integer("tenantId")
    .unsigned()
    .notNullable()
    .references("tenantId")
    .inTable("tenants");

// a foreign key that cannot cross tenants
const sameTenant = (table, column, parent, parentColumn = column) =>
  table
    .foreign(["tenantId", column])
    .references(["tenantId", parentColumn])
    .inTable(parent);

exports.up = async function (knex) {
  await knex.schema.createTable("suppliers", (table) => {
    table.increments("supplierId");
    tenantColumn(table);
    table.string("supplierName", 150).notNullable();
    table.string("phone", 20);
    table.unique(["tenantId", "supplierId"]);
  });

  await knex.schema.createTable("materials", (table) => {
    table.increments("materialId");
    tenantColumn(table);
    table
      .integer("baseUnitId")
      .unsigned()
      .notNullable()
      .references("unitId")
      .inTable("units");
    table.string("materialName", 150).notNullable();
    table.unique(["tenantId", "materialName"]);
    table.unique(["tenantId", "materialId"]);
  });

  await knex.schema.createTable("material_lots", (table) => {
    table.increments("materialLotId");
    table.uuid("clientUuid").notNullable().unique(); // made on the device
    tenantColumn(table);
    table.integer("materialId").unsigned().notNullable();
    table.integer("supplierId").unsigned().notNullable();
    table.integer("receivedById").unsigned().notNullable();
    table.string("lotNumber", 100).notNullable();
    table.decimal("quantityBase", 14, 3).notNullable();
    table.decimal("unitCost", 14, 4).notNullable(); // per base unit
    table.date("expiryDate");
    table
      .enum("status", ["quarantined", "released", "rejected"])
      .notNullable()
      .defaultTo("quarantined");
    table.dateTime("occurredAt").notNullable();
    table.dateTime("syncedAt").notNullable().defaultTo(knex.fn.now());
    table.unique(["tenantId", "materialLotId"]);
    sameTenant(table, "materialId", "materials");
    sameTenant(table, "supplierId", "suppliers");
    sameTenant(table, "receivedById", "users", "userId");
    table.check("?? > 0", ["quantityBase"], "material_lots_quantity_check");
  });

  await knex.schema.createTable("unit_conversions", (table) => {
    table.increments("conversionId");
    tenantColumn(table);
    table
      .integer("unitId")
      .unsigned()
      .notNullable()
      .references("unitId")
      .inTable("units");
    table.integer("productId").unsigned();
    table.integer("materialId").unsigned();
    table.decimal("factorToBase", 14, 6).notNullable(); // 1 carton = 24 pouches
    table.unique(["tenantId", "productId", "unitId"]);
    table.unique(["tenantId", "materialId", "unitId"]);
    sameTenant(table, "productId", "products");
    sameTenant(table, "materialId", "materials");
    table.check(
      "(?? is null) <> (?? is null)",
      ["productId", "materialId"],
      "unit_conversions_item_check",
    );
    table.check("?? > 0", ["factorToBase"], "unit_conversions_factor_check");
  });
};

exports.down = async function (knex) {
  for (const name of [
    "unit_conversions",
    "material_lots",
    "materials",
    "suppliers",
  ]) {
    await knex.schema.dropTableIfExists(name);
  }
};
