exports.up = function (knex) {
  return knex.schema.createTable("tenants", (table) => {
    table.increments("tenantId");
    table.string("tenantName", 150).notNullable();
    table.string("tenantSlug", 100).notNullable().unique();
    table
      .enum("status", ["pending","rejected", "active", "suspended"])
      .notNullable()
      .defaultTo("pending");
    table.dateTime("createdAt").notNullable().defaultTo(knex.fn.now());
    table
      .dateTime("updatedAt")
      .notNullable()
      .defaultTo(knex.raw("CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"));
  });
};

exports.down = function (knex) {
  return knex.schema.dropTableIfExists("tenants");
};
