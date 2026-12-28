exports.up = async function (knex) {
  // one fixed catalogue, shared by every tenant
  await knex.schema.createTable("permissions", (table) => {
    table.increments("permissionId");
    table.string("code", 100).notNullable().unique(); // e.g. "batch.create"
    table.string("description").notNullable();
  });

  await knex.schema.createTable("roles", (table) => {
    table.increments("roleId");
    table
      .integer("tenantId")
      .unsigned()
      .notNullable()
      .references("tenantId")
      .inTable("tenants");
    table.string("roleName", 100).notNullable();
    table.dateTime("createdAt").notNullable().defaultTo(knex.fn.now());
    table.unique(["tenantId", "roleName"]);
    table.unique(["tenantId", "roleId"]); // target for tenant-safe foreign keys
  });

  await knex.schema.createTable("role_permissions", (table) => {
    table.integer("tenantId").unsigned().notNullable();
    table.integer("roleId").unsigned().notNullable();
    table
      .integer("permissionId")
      .unsigned()
      .notNullable()
      .references("permissionId")
      .inTable("permissions");
    table.primary(["roleId", "permissionId"]);
    table
      .foreign(["tenantId", "roleId"])
      .references(["tenantId", "roleId"])
      .inTable("roles")
      .onDelete("CASCADE");
  });

  await knex.schema.alterTable("users", (table) => {
    table.integer("roleId").unsigned();
    // a user can only be given a role from their own tenant
    table
      .foreign(["tenantId", "roleId"])
      .references(["tenantId", "roleId"])
      .inTable("roles");
  });
  // without a tenant there can be no role
  await knex.raw(
    "ALTER TABLE users ADD CONSTRAINT users_role_tenant_check CHECK (roleId IS NULL OR tenantId IS NOT NULL)",
  );
};

exports.down = async function (knex) {
  await knex.raw("ALTER TABLE users DROP CONSTRAINT users_role_tenant_check");
  await knex.schema.alterTable("users", (table) => {
    table.dropForeign(["tenantId", "roleId"]);
    table.dropColumn("roleId");
  });
  await knex.schema.dropTableIfExists("role_permissions");
  await knex.schema.dropTableIfExists("roles");
  await knex.schema.dropTableIfExists("permissions");
};
