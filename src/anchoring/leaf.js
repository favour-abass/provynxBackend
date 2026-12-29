// Turns a database row into a Merkle leaf. See docs/leaf-specification.md.
import { keccak256, toUtf8Bytes } from "ethers";

export const LEAF_VERSION = 1;

// ---- value formats ----
const id = (v) => Number(v);
const text = (v) => String(v).normalize("NFC");
const decimal = (v) => Number(v).toFixed(3);

const pad = (n) => String(n).padStart(2, "0");
const date = (v) =>
  v instanceof Date
    ? `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`
    : String(v).slice(0, 10);

// UTC, to the second. DATETIME strings from MySQL are read as UTC.
const dateTime = (v) => {
  const d =
    v instanceof Date
      ? v
      : new Date(`${String(v).replace(" ", "T").replace(/Z$/, "")}Z`);
  return `${d.toISOString().slice(0, 19)}Z`;
};

// object keys are sorted, because MySQL reorders JSON keys
const sortKeys = (v) => {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, sortKeys(v[k])]),
    );
  }
  return typeof v === "string" ? v.normalize("NFC") : v;
};
const json = (v) => sortKeys(typeof v === "string" ? JSON.parse(v) : v);

// dispatch lines: sorted by line ID
const lines = (v) =>
  [...v]
    .sort((a, b) => a.dispatchLineId - b.dispatchLineId)
    .map((l) => [id(l.dispatchLineId), id(l.batchId), decimal(l.quantityBase)]);

// ---- record types: [field, format] in a FIXED order ----
export const RECORD_TYPES = {
  stage_log: {
    key: "stageLogId",
    fields: [
      ["batchId", id],
      ["stageId", id],
      ["userId", id],
      ["payloadData", json],
      ["occurredAt", dateTime],
    ],
  },
  edit: {
    key: "editId",
    fields: [
      ["entityType", text],
      ["entityId", id],
      ["field", text],
      ["oldValue", text],
      ["newValue", text],
      ["editorId", id],
      ["editedAt", dateTime],
    ],
  },
  qc_check: {
    key: "qcCheckId",
    fields: [
      ["batchId", id],
      ["decidedById", id],
      ["results", json],
      ["decision", text],
      ["occurredAt", dateTime],
    ],
  },
  batch_input: {
    key: "batchInputId",
    fields: [
      ["batchId", id],
      ["materialLotId", id],
      ["quantityBase", decimal],
      ["occurredAt", dateTime],
    ],
  },
  dispatch: {
    key: "dispatchId",
    fields: [
      ["customerId", id],
      ["userId", id],
      ["occurredAt", dateTime],
      ["lines", lines],
    ],
  },
};

export function serialize(type, row) {
  if (!Object.hasOwn(RECORD_TYPES, type))
    throw new Error(`Unknown record type: ${type}`);
  const spec = RECORD_TYPES[type];
  const need = (name) => {
    if (row[name] === undefined) throw new Error(`${type} is missing ${name}`);
    return row[name];
  };
  const values = spec.fields.map(([name, format]) => {
    const value = need(name);
    return [name, value === null ? null : format(value)];
  });
  return JSON.stringify([LEAF_VERSION, type, id(need(spec.key)), values]);
}

export function toLeaf(type, row) {
  const canonical = serialize(type, row);
  return {
    recordId: `${type}:${row[RECORD_TYPES[type].key]}`,
    dataHash: keccak256(toUtf8Bytes(canonical)),
  };
}
