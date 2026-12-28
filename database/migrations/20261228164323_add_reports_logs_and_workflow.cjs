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

exports.up = async function (knex) {
  await knex.schema.createTable("workflow_metadata", (table) => {
    table.increments("metadataId");
    tenantColumn(table);
    table.integer("versionNumber").unsigned().notNullable();
    table.json("configuredPorts").notNullable();
    table.json("customAttributes").notNullable();
    table.dateTime("createdAt").notNullable().defaultTo(knex.fn.now());
    table.unique(["tenantId", "versionNumber"]);
  });

  await knex.schema.createTable("reports", (table) => {
    table.increments("reportId");
    tenantColumn(table);
    table.integer("batchId").unsigned().notNullable();
    table.string("reporterContact", 20);
    table
      .enum("issueType", ["fake_product", "damaged_seal", "expired"])
      .notNullable();
    table.string("gpsLocation", 50);
    table.text("description");
    table
      .enum("status", ["open", "escalated", "resolved"])
      .notNullable()
      .defaultTo("open");
    table.integer("handledById").unsigned();
    table.dateTime("createdAt").notNullable().defaultTo(knex.fn.now());
    table.dateTime("escalatedAt");
    table.unique(["tenantId", "reportId"]);
    sameTenant(table, "batchId", "batches");
    sameTenant(table, "handledById", "users", "userId");
  });

  await knex.schema.createTable("report_images", (table) => {
    table.increments("imageId");
    tenantColumn(table);
    table.integer("reportId").unsigned().notNullable();
    table.string("url", 500).notNullable();
    table.string("publicId").notNullable(); // Cloudinary ID
    sameTenant(table, "reportId", "reports");
  });

  await knex.schema.createTable("edit_log", (table) => {
    table.increments("editId");
    tenantColumn(table);
    table.enum("entityType", ["product", "batch"]).notNullable();
    table.integer("entityId").unsigned().notNullable();
    table.string("field", 100).notNullable();
    table.text("oldValue");
    table.text("newValue");
    table.integer("editorId").unsigned().notNullable();
    table.dateTime("editedAt").notNullable().defaultTo(knex.fn.now());
    table.index(["tenantId", "entityType", "entityId"]);
    sameTenant(table, "editorId", "users", "userId");
  });

  await knex.schema.createTable("audit_log", (table) => {
    table.increments("auditId");
    // both can be empty: platform actions and system jobs
    table
      .integer("tenantId")
      .unsigned()
      .references("tenantId")
      .inTable("tenants");
    table.integer("userId").unsigned().references("userId").inTable("users");
    table.string("action", 100).notNullable();
    table.string("entity", 100).notNullable();
    table.integer("entityId").unsigned();
    table.json("details");
    table.dateTime("createdAt").notNullable().defaultTo(knex.fn.now());
    table.index(["tenantId", "createdAt"]);
  });
};

exports.down = async function (knex) {
  for (const name of [
    "audit_log",
    "edit_log",
    "report_images",
    "reports",
    "workflow_metadata",
  ]) {
    await knex.schema.dropTableIfExists(name);
  }
};
