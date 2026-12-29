// OpenZeppelin's own library: double-hashed leaves and sorted pairs,
// so proofs match MerkleProof in AnchorRegistry.
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";

const ENCODING = ["string", "bytes32"];
const values = ({ recordId, dataHash }) => [recordId, dataHash];

export const leafHash = (leaf) =>
  StandardMerkleTree.of([values(leaf)], ENCODING).root;

export function buildTree(leaves) {
  if (leaves.length === 0)
    throw new Error("Cannot build a tree with no leaves");
  if (new Set(leaves.map((l) => l.recordId)).size !== leaves.length) {
    throw new Error("Duplicate record in tree");
  }
  const tree = StandardMerkleTree.of(leaves.map(values), ENCODING);
  return {
    root: tree.root,
    proofs: leaves.map((leaf) => ({
      ...leaf,
      leafHash: tree.leafHash(values(leaf)),
      proof: tree.getProof(values(leaf)),
    })),
  };
}

export const verifyProof = (root, leaf, proof) =>
  StandardMerkleTree.verify(root, ENCODING, values(leaf), proof);
