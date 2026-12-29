import { test } from "node:test";
import assert from "node:assert/strict";
import { serialize, toLeaf } from "./leaf.js";
import { buildTree, leafHash, verifyProof } from "./merkle.js";

const log = (over = {}) => ({
  stageLogId: 1,
  batchId: 2,
  stageId: 3,
  userId: 4,
  payloadData: { pH: 7.1, note: "Filtered" },
  occurredAt: "2026-12-29 10:00:00",
  ...over,
});
const leaves = [1, 2, 3].map((n) =>
  toLeaf("stage_log", log({ stageLogId: n })),
);

test("same data gives the same root, in any order", () => {
  assert.equal(buildTree(leaves).root, buildTree([...leaves].reverse()).root);
});

test("a one-character change gives a different root", () => {
  const changed = toLeaf(
    "stage_log",
    log({ stageLogId: 1, payloadData: { pH: 7.1, note: "Filtereb" } }),
  );
  assert.notEqual(
    buildTree([changed, ...leaves.slice(1)]).root,
    buildTree(leaves).root,
  );
});

test("key order and date type do not matter", () => {
  const same = log({
    payloadData: '{"note":"Filtered","pH":7.1}',
    occurredAt: new Date("2026-12-29T10:00:00Z"),
  });
  assert.equal(serialize("stage_log", same), serialize("stage_log", log()));
});

test("valid proofs pass", () => {
  const { root, proofs } = buildTree(leaves);
  for (const p of proofs) {
    assert.ok(verifyProof(root, p, p.proof));
    assert.equal(p.leafHash, leafHash(p));
  }
});

test("wrong proofs fail", () => {
  const { root, proofs } = buildTree(leaves);
  assert.equal(verifyProof(root, proofs[0], proofs[1].proof), false);
  assert.equal(
    verifyProof(
      root,
      { ...proofs[0], dataHash: proofs[1].dataHash },
      proofs[0].proof,
    ),
    false,
  );
});

test("a tree with one record works", () => {
  const { root, proofs } = buildTree([leaves[0]]);
  assert.ok(verifyProof(root, leaves[0], proofs[0].proof));
});

test("missing fields, empty trees and duplicates are refused", () => {
  assert.throws(() => serialize("stage_log", { stageLogId: 1 }));
  assert.throws(() => buildTree([]));
  assert.throws(() => buildTree([leaves[0], leaves[0]]));
});
