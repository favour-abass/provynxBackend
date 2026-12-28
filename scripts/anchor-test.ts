import { readFile } from "node:fs/promises";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { network } from "hardhat";

const { ethers, networkName } = await network.create();

const { address, abi } = JSON.parse(
  await readFile(`contracts/deployments/${networkName}.json`, "utf8"),
);
const [wallet] = await ethers.getSigners();
const registry = new ethers.Contract(address, abi, wallet);

// Test data only. The period label is unique, so the script can be run again.
const records = [
  ["log-1", ethers.id("test record 1")],
  ["log-2", ethers.id("test record 2")],
];
const tree = StandardMerkleTree.of(records, ["string", "bytes32"]);
const tenant = ethers.id("test-tenant");
const period = ethers.id(`test-${Date.now()}`);

console.log(`Anchoring on ${networkName}...`);
const tx = await registry.anchorRoot(tenant, period, tree.root, records.length);
const receipt = await tx.wait();
console.log(`Transaction: ${tx.hash}`);
console.log(`Gas used:    ${receipt.gasUsed}`);

const [root, count] = await registry.getRoot(tenant, period);
console.log(`Sent root:   ${tree.root}`);
console.log(`Read root:   ${root}`);
console.log(`Records:     ${count}`);
console.log(root === tree.root ? "PASS: roots match" : "FAIL: roots differ");
