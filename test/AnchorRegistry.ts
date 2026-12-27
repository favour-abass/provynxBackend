import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

const tenant = ethers.id("3f2b8c1e-9a4d-4e7b-b1c2-6d5e8f0a1b2c");
const otherTenant = ethers.id("a7d94f30-52c8-4b16-9e0d-1c3f7a8b9d42");
const period = ethers.id("2026-11-30");

// Each record: [recordId, hash of the record's data]
const records = [
  ["log-1", ethers.id("batch 1 filtered")],
  ["log-2", ethers.id("batch 1 bottled")],
  ["log-3", ethers.id("expiry date edited")],
];
const tree = StandardMerkleTree.of(records, ["string", "bytes32"]);
const count = BigInt(records.length);

async function deploy() {
  const [owner, signer, stranger] = await ethers.getSigners();
  const registry = await ethers.deployContract("AnchorRegistry", [signer.address]);
  return { registry, owner, signer, stranger };
}

async function deployAndAnchor() {
  const ctx = await deploy();
  await ctx.registry.connect(ctx.signer).anchorRoot(tenant, period, tree.root, count);
  return ctx;
}

describe("AnchorRegistry", function () {
  it("anchors a root and stores it", async function () {
    const { registry } = await networkHelpers.loadFixture(deployAndAnchor);
    const [root, recordCount, timestamp] = await registry.getRoot(tenant, period);
    expect(root).to.equal(tree.root);
    expect(recordCount).to.equal(count);
    expect(timestamp).to.equal(BigInt(await networkHelpers.time.latest()));
  });

  it("emits RootAnchored", async function () {
    const { registry, signer } = await networkHelpers.loadFixture(deploy);
    const nextTime = (await networkHelpers.time.latest()) + 10;
    await networkHelpers.time.setNextBlockTimestamp(nextTime);
    await expect(registry.connect(signer).anchorRoot(tenant, period, tree.root, count))
      .to.emit(registry, "RootAnchored")
      .withArgs(tenant, period, tree.root, count, nextTime);
  });

  it("rejects a duplicate period for the same tenant", async function () {
    const { registry, signer } = await networkHelpers.loadFixture(deployAndAnchor);
    await expect(registry.connect(signer).anchorRoot(tenant, period, ethers.id("new"), 1n))
      .to.be.revertedWithCustomError(registry, "AlreadyAnchored")
      .withArgs(tenant, period);
  });

  it("lets another tenant use the same period", async function () {
    const { registry, signer } = await networkHelpers.loadFixture(deployAndAnchor);
    await registry.connect(signer).anchorRoot(otherTenant, period, tree.root, count);
    expect(await registry.isAnchored(otherTenant, period)).to.equal(true);
  });

  it("rejects unauthorised callers, including the owner", async function () {
    const { registry, owner, stranger } = await networkHelpers.loadFixture(deploy);
    for (const caller of [stranger, owner]) {
      await expect(registry.connect(caller).anchorRoot(tenant, period, tree.root, count))
        .to.be.revertedWithCustomError(registry, "NotSigner");
    }
  });

  it("accepts a correct proof for every record", async function () {
    const { registry } = await networkHelpers.loadFixture(deployAndAnchor);
    for (const [i, record] of tree.entries()) {
      const ok = await registry.verifyProof(tenant, period, tree.getProof(i), tree.leafHash(record));
      expect(ok).to.equal(true);
    }
  });

  it("rejects a tampered record", async function () {
    const { registry } = await networkHelpers.loadFixture(deployAndAnchor);
    const tampered = tree.leafHash(["log-1", ethers.id("batch 1 NOT filtered")]);
    expect(await registry.verifyProof(tenant, period, tree.getProof(0), tampered)).to.equal(false);
  });
});