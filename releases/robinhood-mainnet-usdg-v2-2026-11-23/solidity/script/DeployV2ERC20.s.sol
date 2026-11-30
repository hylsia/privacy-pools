// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
import {Script} from "forge-std/Script.sol";
import {PrivacyPoolV2ERC20} from "../src/v2/PrivacyPoolV2ERC20.sol";
import {IWithdrawVerifier, ICommitmentVerifier} from "../src/interfaces/IVerifiers.sol";

contract DeployV2ERC20 is Script {
    function run() external {
        require(block.chainid == vm.envUint("PRIVACY_DEPLOY_CHAIN_ID"), "Unexpected deployment chain");
        address sender = vm.envAddress("PRIVACY_DEPLOYER_ADDRESS");
        address asset = vm.envAddress("PRIVACY_TOKEN_ADDRESS");
        address owner = vm.envAddress("PRIVACY_POOL_OWNER");
        address publisher = vm.envAddress("PRIVACY_ASP_POSTMAN");
        IWithdrawVerifier withdrawVerifier = IWithdrawVerifier(vm.envAddress("PRIVACY_WITHDRAW_VERIFIER"));
        ICommitmentVerifier commitmentVerifier = ICommitmentVerifier(vm.envAddress("PRIVACY_COMMITMENT_VERIFIER"));
        uint256 minimum = vm.envUint("PRIVACY_MIN_DEPOSIT_UNITS");
        if (vm.envOr("PRIVACY_DEPLOY_USE_ENV_KEY", false)) {
            uint256 key = vm.envUint("DEPLOY_PRIVATE_KEY_MAINNET");
            require(vm.addr(key) == sender, "Deployment signer mismatch");
            vm.startBroadcast(key);
        } else vm.startBroadcast(sender);
        new PrivacyPoolV2ERC20(asset, owner, publisher, withdrawVerifier, commitmentVerifier, minimum);
        vm.stopBroadcast();
    }
}
