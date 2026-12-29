# Leaf specification (version 1)

## Which records become leaves

| Type | Table | One leaf per |
|---|---|---|
| `stage_log` | `batch_stage_logs` | stage recorded |
| `qc_check` | `qc_checks` | release or reject decision |
| `batch_input` | `batch_inputs` | raw material lot used |
| `dispatch` | `dispatches` with `dispatch_lines` | dispatch, including all its lines |
| `edit` | `edit_log` | field created or changed |

## Tracked fields

Creating a product or batch writes one `edit_log` row for each tracked field, with `oldValue` empty. Every later change writes another row. Verification can then compare the current row with the latest logged value.

- **Product:** categoryId, baseUnitId, productName, size, allergyInfo, nafdacNumber, tags, isActive
- **Batch:** productId, batchNumber, manufactureDate, expiryDate, expectedYield, actualYield, wastageReason
- **Batch recall:** a change of `status` to `recalled` is logged. Release and rejection are covered by `qc_check`.

Not tracked: `updatedAt`, `syncedAt`, internal keys.

## Canonical serialization

A JSON array: `[version, type, id, [[field, value], ...]]`, with fields in the order defined in `src/anchoring/leaf.js`.

- Text is Unicode NFC. Empty database values are `null`.
- Dates are `YYYY-MM-DD`. Date and time values are UTC to the second: `YYYY-MM-DDTHH:mm:ssZ`.
- Quantities have exactly three decimal places.
- Keys inside JSON values are sorted.
- Dispatch lines are sorted by line ID.

## Hashing

- `dataHash = keccak256(UTF-8 bytes of the serialization)`
- Leaf = `[recordId (string), dataHash (bytes32)]`, where `recordId` is `type:id`
- The tree is OpenZeppelin `StandardMerkleTree`: double-hashed leaves and sorted pairs.

Any change to these rules needs a new version number. Old anchors must still be checked with the old rules.
