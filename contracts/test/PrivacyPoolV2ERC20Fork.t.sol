// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {PrivacyPoolV2ERC20} from "../src/v2/PrivacyPoolV2ERC20.sol";
import {ERC20MockWithdrawVerifier, ERC20MockCommitmentVerifier} from "./PrivacyPoolV2ERC20.t.sol";
interface CanonicalToken {
    function decimals() external view returns (uint8);
    function symbol() external view returns (string memory);
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
}
/// Opt-in RPC forks. Actual issuer token proxies; local test funds and mock verifiers. Never broadcasts.
contract PrivacyPoolV2ERC20ForkTest is Test {
    function _accept(string memory rpc, uint256 chain, address asset, string memory symbol) internal {
        vm.createSelectFork(rpc);
        assertEq(block.chainid, chain);
        CanonicalToken token = CanonicalToken(asset);
        assertEq(token.decimals(), 6); assertEq(token.symbol(), symbol);
        PrivacyPoolV2ERC20 pool = new PrivacyPoolV2ERC20(asset, address(this), address(this), new ERC20MockWithdrawVerifier(), new ERC20MockCommitmentVerifier(), 0);
        address depositor = address(0xD001); address recipient = address(0xD002); address relayer = address(0xD003);
        deal(asset, depositor, 100_000_000);
        uint256 beforeRecipient = token.balanceOf(recipient); uint256 beforeRelayer = token.balanceOf(relayer);
        vm.startPrank(depositor); token.approve(address(pool), 100_000_000); pool.deposit(100_000_000, 123, 456); vm.stopPrank();
        assertEq(token.balanceOf(address(pool)), 100_000_000); assertEq(token.balanceOf(depositor), 0);
        pool.updateASPRoot(999, "local fork accounting");
        PrivacyPoolV2ERC20.Withdrawal memory w = PrivacyPoolV2ERC20.Withdrawal(recipient, relayer, 1_000_000, 0);
        uint256[6] memory signals = [uint256(777), uint256(888), uint256(100_000_000), pool.getLastRoot(), uint256(999), pool.computeContext(w)];
        PrivacyPoolV2ERC20.Groth16Proof memory proof;
        pool.withdraw(w, proof, signals);
        assertEq(token.balanceOf(address(pool)), 0); assertEq(token.balanceOf(recipient) - beforeRecipient, 99_000_000); assertEq(token.balanceOf(relayer) - beforeRelayer, 1_000_000);
    }
    function testFork_robinhoodUSDG() public { string memory rpc = vm.envOr("PRIVACY_FORK_ROBINHOOD_RPC", string("")); if (bytes(rpc).length == 0) { vm.skip(true); return; } _accept(rpc, 4663, 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168, "USDG"); }
    function testFork_ethereumUSDC() public { string memory rpc = vm.envOr("PRIVACY_FORK_ETHEREUM_RPC", string("")); if (bytes(rpc).length == 0) { vm.skip(true); return; } _accept(rpc, 1, 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48, "USDC"); }
    function testFork_ethereumUSDG() public { string memory rpc = vm.envOr("PRIVACY_FORK_ETHEREUM_RPC", string("")); if (bytes(rpc).length == 0) { vm.skip(true); return; } _accept(rpc, 1, 0xe343167631d89B6Ffc58B88d6b7fB0228795491D, "USDG"); }
}
