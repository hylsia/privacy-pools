// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {PrivacyPoolV2Factory} from "./PrivacyPoolV2Factory.sol";
import {PrivacyPoolV2ERC20} from "../PrivacyPoolV2ERC20.sol";
import {ICommitmentVerifier, IWithdrawVerifier} from "../../interfaces/IVerifiers.sol";

/// @notice Anyone can create a single-token pool with the factory's fixed verifiers.
/// @dev Creation does not endorse a token. Issuer freezes/upgrades can prevent token exits.
contract PrivacyPoolV2ERC20Factory is PrivacyPoolV2Factory {
    constructor(
        IWithdrawVerifier withdrawVerifier,
        ICommitmentVerifier commitmentVerifier,
        bytes32 releaseId,
        bytes32 artifactManifestSha256
    ) PrivacyPoolV2Factory(withdrawVerifier, commitmentVerifier, releaseId, artifactManifestSha256) {}

    /// @notice The caller owns the new pool. Tokens go to the pool only through a later user deposit.
    function createPool(address asset, address publisher, uint256 minimumDeposit)
        external
        returns (PrivacyPoolV2ERC20 pool)
    {
        _checkVerifiers();
        pool = new PrivacyPoolV2ERC20(
            asset, msg.sender, publisher, WITHDRAW_VERIFIER, COMMITMENT_VERIFIER, minimumDeposit
        );
        _record(address(pool), asset, publisher, minimumDeposit, pool.SCOPE());
    }
}
