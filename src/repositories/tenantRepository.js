// The only way application code should reach tenant-owned tables.

const EDITABLE = "editable"; // create, read, update
const APPEND_ONLY = "appendOnly"; // create and read only

const TABLES = {
  users: EDITABLE,
  roles: EDITABLE,
  role_permissions: EDITABLE,
  stages: EDITABLE,
  categories: EDITABLE,
  suppliers: EDITABLE,
  materials: EDITABLE,
  material_lots: EDITABLE,
  unit_conversions: EDITABLE,
  customers: EDITABLE,
  reports: EDITABLE,
  report_images: EDITABLE,
  merkle_anchors: EDITABLE,
  workflow_metadata: APPEND_ONLY, // a change is a new version
  batch_inputs: APPEND_ONLY,
  batch_stage_logs: APPEND_ONLY,
  qc_checks: APPEND_ONLY,
  dispatches: APPEND_ONLY,
  dispatch_lines: APPEND_ONLY,
  stock_movements: APPEND_ONLY,
  edit_log: APPEND_ONLY,
  audit_log: APPEND_ONLY,
  merkle_leaves: APPEND_ONLY,
};

// products and batches can only be changed through updateLogged()
const LOGGED = {
  product: {
    table: "products",
    key: "productId",
    fields: [
      "categoryId",
      "productName",
      "size",
      "allergyInfo",
      "nafdacNumber",
      "tags",
      "isActive",
    ],
  },
  batch: {
    table: "batches",
    key: "batchId",
    fields: ["manufactureDate", "expiryDate", "actualYield", "wastageReason"],
  },
};
TABLES.products = APPEND_ONLY;
TABLES.batches = APPEND_ONLY;

const asText = (value) => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(
      value.getDate(),
    )}`;
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

export function forTenant(db, tenantId) {
  if (!Number.isInteger(tenantId) || tenantId <= 0) {
    throw new Error("A valid tenantId is required");
  }

  // every read and update starts here, so the filter cannot be forgotten
  const scoped = (table, conn = db) =>
    conn(table).where(`${table}.tenantId`, tenantId);

  function table(name) {
    if (!Object.hasOwn(TABLES, name))
      throw new Error(`Not a tenant table: ${name}`);

    const repo = {
      find: (filters = {}) => scoped(name).where({ ...filters }),
      findOne: (filters) =>
        scoped(name)
          .where({ ...filters })
          .first(),
      // tenantId is written last, so the caller cannot override it
      create: (data) => db(name).insert({ ...data, tenantId }),
    };

    if (TABLES[name] === EDITABLE) {
      repo.update = (filters, changes) => {
        if (!filters || Object.keys(filters).length === 0) {
          throw new Error("update needs a filter");
        }
        const { tenantId: _ignored, ...safe } = changes;
        return scoped(name)
          .where({ ...filters })
          .update(safe);
      };
    }
    return repo;
  }

  // change a product or batch and record every old and new value
  function updateLogged(entityType, entityId, changes, editorId) {
    const entity = LOGGED[entityType];
    if (!entity) throw new Error(`Unknown entity: ${entityType}`);

    return db.transaction(async (trx) => {
      const row = await scoped(entity.table, trx)
        .where(entity.key, entityId)
        .forUpdate()
        .first();
      if (!row) throw new Error(`${entityType} not found`);

      const update = {};
      for (const [field, value] of Object.entries(changes)) {
        if (!entity.fields.includes(field))
          throw new Error(`${field} cannot be edited`);
        const oldValue = asText(row[field]);
        const newValue = asText(value);
        if (oldValue === newValue) continue;

        update[field] =
          field === "tags" && value !== null ? JSON.stringify(value) : value;
        await trx("edit_log").insert({
          tenantId,
          entityType,
          entityId,
          field,
          oldValue,
          newValue,
          editorId,
        });
      }
      if (Object.keys(update).length > 0) {
        await scoped(entity.table, trx)
          .where(entity.key, entityId)
          .update(update);
      }
    });
  }

  // the only way out of quarantine
  function recordQcDecision({
    batchId,
    decidedById,
    results,
    decision,
    clientUuid,
    occurredAt,
  }) {
    return db.transaction(async (trx) => {
      const batch = await scoped("batches", trx)
        .where({ batchId })
        .forUpdate()
        .first();
      if (!batch) throw new Error("batch not found");
      if (batch.status !== "quarantined")
        throw new Error(`batch is already ${batch.status}`);

      await trx("qc_checks").insert({
        tenantId,
        batchId,
        decidedById,
        decision,
        clientUuid,
        occurredAt,
        results: JSON.stringify(results),
      });
      await scoped("batches", trx)
        .where({ batchId })
        .update({ status: decision });
    });
  }

  return { tenantId, table, updateLogged, recordQcDecision };
}
