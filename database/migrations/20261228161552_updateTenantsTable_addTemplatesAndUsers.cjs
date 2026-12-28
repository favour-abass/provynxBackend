const { randomUUID } = require("node:crypto");

exports.up = async function (knex) {
  await knex.schema.createTable("domain_templates", (table) => {
    table.increments("templateId");
    table.string("templateName", 100).notNullable().unique();
    table.json("definition").notNullable();
  });

  await knex.schema.alterTable("tenants", (table) => {
    table.uuid("uuid").unique(); // hashed on-chain
    table.enum("domainSector", ["food", "cosmetics", "water", "beverages"]);
    table.string("subscriptionTier", 50).notNullable().defaultTo("free");
    table
      .integer("templateId")
      .unsigned()
      .references("templateId")
      .inTable("domain_templates");
  });

  // give existing tenants a random UUID, then make the column required
  const tenants = await knex("tenants").select("tenantId");
  for (const { tenantId } of tenants) {
    await knex("tenants").where({ tenantId }).update({ uuid: randomUUID() });
  }
  await knex.raw("ALTER TABLE tenants MODIFY uuid CHAR(36) NOT NULL");

  // roleId is added by the roles migration, once the roles table exists
  await knex.schema.createTable("users", (table) => {
    table.increments("userId");
    table
      .integer("tenantId")
      .unsigned()
      .references("tenantId")
      .inTable("tenants");
    table.string("fullName", 150).notNullable();
    table.string("email", 191).notNullable().unique();
    table.string("passwordHash").notNullable();
    table.boolean("isPlatformAdmin").notNullable().defaultTo(false);
    table.dateTime("createdAt").notNullable().defaultTo(knex.fn.now());
    table
      .dateTime("updatedAt")
      .notNullable()
      .defaultTo(knex.raw("CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"));
    table.unique(["tenantId", "userId"]); // target for tenant-safe foreign keys
    // a platform admin has no tenant; everyone else must have one
    table.check(
      "(?? = 1) = (?? is null)",
      ["isPlatformAdmin", "tenantId"],
      "users_admin_tenant_check",
    );
  });
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists("users");
  await knex.schema.alterTable("tenants", (table) => {
    table.dropForeign("templateId");
    table.dropColumns("uuid", "domainSector", "subscriptionTier", "templateId");
  });
  await knex.schema.dropTableIfExists("domain_templates");
};
