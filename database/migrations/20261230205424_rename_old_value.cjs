exports.up = (knex) =>
  knex.schema.alterTable("edit_log", (table) =>
    table.renameColumn("oldValue", "ogValue"),
  );

exports.down = (knex) =>
  knex.schema.alterTable("edit_log", (table) =>
    table.renameColumn("ogValue", "oldValue"),
  );
