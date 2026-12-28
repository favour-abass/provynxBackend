exports.up = async function (knex) {
  await knex.schema.createTable("stages", (table) => {
    table.increments("stageId");
    table
      .integer("tenantId")
      .unsigned()
      .notNullable()
      .references("tenantId")
      .inTable("tenants");
    table.integer("roleId").unsigned().notNullable(); // one role per stage
    table.string("stageName", 100).notNullable();
    table.integer("position").unsigned().notNullable(); // order in the workflow
    table.unique(["tenantId", "position"]);
    table.unique(["tenantId", "stageId"]);
    table
      .foreign(["tenantId", "roleId"])
      .references(["tenantId", "roleId"])
      .inTable("roles");
  });

  await knex.schema.createTable("categories", (table) => {
    table.increments("categoryId");
    table
      .integer("tenantId")
      .unsigned()
      .notNullable()
      .references("tenantId")
      .inTable("tenants");
    table.string("categoryName", 100).notNullable();
    table.unique(["tenantId", "categoryName"]);
    table.unique(["tenantId", "categoryId"]);
  });
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists("categories");
  await knex.schema.dropTableIfExists("stages");
};
