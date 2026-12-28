exports.up = async function (knex) {
  await knex.schema.createTable("units", (table) => {
    table.increments("unitId");
    table.string("code", 30).notNullable().unique(); // "kg", "pouch", "carton"
  });

  await knex.schema.createTable("products", (table) => {
    table.increments("productId");
    table
      .integer("tenantId")
      .unsigned()
      .notNullable()
      .references("tenantId")
      .inTable("tenants");
    table.integer("categoryId").unsigned().notNullable();
    table
      .integer("baseUnitId")
      .unsigned()
      .notNullable()
      .references("unitId")
      .inTable("units"); // stock is counted in this unit
    table.string("productName", 150).notNullable();
    table.string("size", 50).notNullable();
    table.text("allergyInfo");
    table.string("nafdacNumber", 50);
    table.json("tags");
    table.boolean("isActive").notNullable().defaultTo(true); // archive, never delete
    table.dateTime("createdAt").notNullable().defaultTo(knex.fn.now());
    table
      .dateTime("updatedAt")
      .notNullable()
      .defaultTo(knex.raw("CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"));
    table.unique(["tenantId", "productId"]);
    table
      .foreign(["tenantId", "categoryId"])
      .references(["tenantId", "categoryId"])
      .inTable("categories");
  });
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists("products");
  await knex.schema.dropTableIfExists("units");
};
