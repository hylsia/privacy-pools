// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {PrivacyPoolV2Factory} from "./PrivacyPoolV2Factory.sol";
import {PrivacyPoolV2ETH} from "../PrivacyPoolV2ETH.sol";
import {ICommitmentVerifier, IWithdrawVerifier} from "../../interfaces/IVerifiers.sol";

/// @notice Anyone can create a native ETH pool with the factory's fixed verifiers.
contract PrivacyPoolV2ETHFactory is PrivacyPoolV2Factory {
    constructor(
        IWithdrawVerifier withdrawVerifier,
        ICommitmentVerifier commitmentVerifier,
        bytes32 releaseId,
        bytes32 artifactManifestSha256
    ) PrivacyPoolV2Factory(withdrawVerifier, commitmentVerifier, releaseId, artifactManifestSha256) {}

    /// @notice The caller owns the new pool. No ETH or note secrets are accepted by the factory.
    function createPool(address publisher, uint256 minimumDeposit) external returns (PrivacyPoolV2ETH pool) {
        _checkVerifiers();
        pool = new PrivacyPoolV2ETH(msg.sender, publisher, WITHDRAW_VERIFIER, COMMITMENT_VERIFIER, minimumDeposit);
        _record(address(pool), pool.ASSET(), publisher, minimumDeposit, pool.SCOPE());
    }
}
