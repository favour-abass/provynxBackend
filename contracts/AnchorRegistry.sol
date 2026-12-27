// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/**
 * @title AnchorRegistry
 * @notice Tamper-evidence layer for the multi-tenant traceability platform.
 *         The backend batches each tenant's stage-log entries and key product
 *         edits for a period (e.g. one day) into a Merkle tree and anchors only
 *         the root here. Full records stay off-chain in MySQL.
 *
 * Design rules:
 *  - Only the backend signer wallet can anchor.
 *  - A (tenant, period) pair can be anchored exactly once; roots are immutable.
 *  - No business data on-chain: tenant IDs are stored only as hashes.
 *
 * Off-chain conventions (the backend must follow these):
 *  - tenantIdHash = keccak256(tenant UUID). Use a random UUID, not a guessable
 *    name or sequential ID, otherwise the hash can be brute-forced.
 *  - periodId     = keccak256(period label), e.g. keccak256("2026-11-30").
 *  - Leaves are double-hashed, as produced by StandardMerkleTree from the
 *    OpenZeppelin merkle-tree npm package. verifyProof() takes the
 *    already-computed leaf hash.
 */
contract AnchorRegistry is Ownable {
    struct Anchor {
        bytes32 root;        // slot 1
        uint64 recordCount;  // slot 2 (packed with timestamp)
        uint64 timestamp;
    }

    /// @notice Wallet allowed to anchor roots (the backend's signing key).
    address public signer;

    // tenantIdHash => periodId => anchor
    mapping(bytes32 => mapping(bytes32 => Anchor)) private _anchors;

    event RootAnchored(
        bytes32 indexed tenantIdHash,
        bytes32 indexed periodId,
        bytes32 root,
        uint64 recordCount,
        uint64 timestamp
    );
    event SignerUpdated(address indexed previousSigner, address indexed newSigner);

    error NotSigner();
    error ZeroAddress();
    error InvalidRoot();
    error InvalidRecordCount();
    error AlreadyAnchored(bytes32 tenantIdHash, bytes32 periodId);
    error NotAnchored(bytes32 tenantIdHash, bytes32 periodId);

    modifier onlySigner() {
        if (msg.sender != signer) revert NotSigner();
        _;
    }

    /// @param initialSigner The backend wallet. The deployer becomes owner and
    ///        can rotate the signer, but cannot anchor unless it is the signer.
    constructor(address initialSigner) Ownable(msg.sender) {
        if (initialSigner == address(0)) revert ZeroAddress();
        signer = initialSigner;
        emit SignerUpdated(address(0), initialSigner);
    }

    /// @notice Rotate the backend signer (key rotation or compromise).
    function setSigner(address newSigner) external onlyOwner {
        if (newSigner == address(0)) revert ZeroAddress();
        emit SignerUpdated(signer, newSigner);
        signer = newSigner;
    }

    /// @notice Anchor a period's Merkle root for a tenant. Write-once.
    function anchorRoot(
        bytes32 tenantIdHash,
        bytes32 periodId,
        bytes32 root,
        uint64 recordCount
    ) external onlySigner {
        if (root == bytes32(0)) revert InvalidRoot();
        if (recordCount == 0) revert InvalidRecordCount();

        Anchor storage a = _anchors[tenantIdHash][periodId];
        if (a.root != bytes32(0)) revert AlreadyAnchored(tenantIdHash, periodId);

        uint64 ts = uint64(block.timestamp);
        a.root = root;
        a.recordCount = recordCount;
        a.timestamp = ts;

        emit RootAnchored(tenantIdHash, periodId, root, recordCount, ts);
    }

    /// @notice Read an anchor. Reverts if the period has not been anchored.
    function getRoot(bytes32 tenantIdHash, bytes32 periodId)
        external
        view
        returns (bytes32 root, uint64 recordCount, uint64 timestamp)
    {
        Anchor storage a = _anchors[tenantIdHash][periodId];
        if (a.root == bytes32(0)) revert NotAnchored(tenantIdHash, periodId);
        return (a.root, a.recordCount, a.timestamp);
    }

    /// @notice Whether a (tenant, period) pair has been anchored.
    function isAnchored(bytes32 tenantIdHash, bytes32 periodId) external view returns (bool) {
        return _anchors[tenantIdHash][periodId].root != bytes32(0);
    }

    /// @notice Optional on-chain check that `leaf` is part of the anchored tree.
    /// @dev Reverts if the period is not anchored. The same check can be done
    ///      off-chain for free using the root from getRoot().
    function verifyProof(
        bytes32 tenantIdHash,
        bytes32 periodId,
        bytes32[] calldata proof,
        bytes32 leaf
    ) external view returns (bool) {
        Anchor storage a = _anchors[tenantIdHash][periodId];
        if (a.root == bytes32(0)) revert NotAnchored(tenantIdHash, periodId);
        return MerkleProof.verifyCalldata(proof, a.root, leaf);
    }
}
