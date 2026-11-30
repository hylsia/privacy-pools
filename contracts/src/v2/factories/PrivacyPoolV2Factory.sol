// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {ICommitmentVerifier, IWithdrawVerifier} from "../../interfaces/IVerifiers.sol";

/// @notice Shared immutable configuration for permissionless pool creation.
/// @dev Release identifiers are integrity labels, not proof of an audit or an independent ceremony.
///      A factory has no owner, upgrade mechanism, signer, fee, or authority over its pools.
abstract contract PrivacyPoolV2Factory {
    string public constant FACTORY_VERSION = "hylsia-pp-v2-factory-1";

    IWithdrawVerifier public immutable WITHDRAW_VERIFIER;
    ICommitmentVerifier public immutable COMMITMENT_VERIFIER;
    bytes32 public immutable WITHDRAW_VERIFIER_CODE_HASH;
    bytes32 public immutable COMMITMENT_VERIFIER_CODE_HASH;
    bytes32 public immutable RELEASE_ID;
    bytes32 public immutable ARTIFACT_MANIFEST_SHA256;

    /// @notice Original creator, even if that creator later transfers pool ownership.
    mapping(address pool => address creator) public creatorOf;

    event PoolCreated(
        address indexed pool,
        address indexed creator,
        address indexed asset,
        address publisher,
        uint256 minimumDeposit,
        uint256 scope
    );

    error InvalidRelease();
    error InvalidVerifier();
    error VerifierCodeChanged();

    constructor(
        IWithdrawVerifier withdrawVerifier,
        ICommitmentVerifier commitmentVerifier,
        bytes32 releaseId,
        bytes32 artifactManifestSha256
    ) {
        if (releaseId == bytes32(0) || artifactManifestSha256 == bytes32(0)) revert InvalidRelease();
        if (
            address(withdrawVerifier).code.length == 0 || address(commitmentVerifier).code.length == 0
                || address(withdrawVerifier) == address(commitmentVerifier)
        ) revert InvalidVerifier();
        WITHDRAW_VERIFIER = withdrawVerifier;
        COMMITMENT_VERIFIER = commitmentVerifier;
        WITHDRAW_VERIFIER_CODE_HASH = address(withdrawVerifier).codehash;
        COMMITMENT_VERIFIER_CODE_HASH = address(commitmentVerifier).codehash;
        RELEASE_ID = releaseId;
        ARTIFACT_MANIFEST_SHA256 = artifactManifestSha256;
    }

    function _checkVerifiers() internal view {
        if (
            address(WITHDRAW_VERIFIER).code.length == 0 || address(COMMITMENT_VERIFIER).code.length == 0
                || address(WITHDRAW_VERIFIER).codehash != WITHDRAW_VERIFIER_CODE_HASH
                || address(COMMITMENT_VERIFIER).codehash != COMMITMENT_VERIFIER_CODE_HASH
        ) revert VerifierCodeChanged();
    }

    function _record(address pool, address asset, address publisher, uint256 minimum, uint256 scope) internal {
        creatorOf[pool] = msg.sender;
        emit PoolCreated(pool, msg.sender, asset, publisher, minimum, scope);
    }
}
