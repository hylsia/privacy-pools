// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {PrivacyPoolV2} from "../src/v2/PrivacyPoolV2.sol";
import {PrivacyPoolV2ETH} from "../src/v2/PrivacyPoolV2ETH.sol";
import {PrivacyPoolV2ERC20} from "../src/v2/PrivacyPoolV2ERC20.sol";
import {PrivacyPoolV2Factory} from "../src/v2/factories/PrivacyPoolV2Factory.sol";
import {PrivacyPoolV2ETHFactory} from "../src/v2/factories/PrivacyPoolV2ETHFactory.sol";
import {PrivacyPoolV2ERC20Factory} from "../src/v2/factories/PrivacyPoolV2ERC20Factory.sol";
import {WithdrawVerifierV2Dev} from "../src/v2/dev-verifiers/WithdrawVerifierV2Dev.sol";
import {CommitmentVerifierV2Dev} from "../src/v2/dev-verifiers/CommitmentVerifierV2Dev.sol";
import {IWithdrawVerifier, ICommitmentVerifier} from "../src/interfaces/IVerifiers.sol";
import {ERC20TestToken, ERC20MockWithdrawVerifier, ERC20MockCommitmentVerifier} from "./PrivacyPoolV2ERC20.t.sol";
import {PoseidonT3} from "poseidon-solidity/PoseidonT3.sol";

contract PrivacyPoolV2FactoryTest is Test {
    address constant ALICE = address(0xA11CE);
    address constant BOB = address(0xB0B);
    address constant PUBLISHER = address(0xC001);
    bytes32 constant RELEASE = keccak256("LOCAL DEVELOPMENT ONLY");
    bytes32 constant MANIFEST = keccak256("LOCAL DEVELOPMENT MANIFEST");
    IWithdrawVerifier withdrawVerifier;
    ICommitmentVerifier commitmentVerifier;
    PrivacyPoolV2ETHFactory nativeFactory;
    PrivacyPoolV2ERC20Factory tokenFactory;

    function setUp() public {
        withdrawVerifier = IWithdrawVerifier(address(new WithdrawVerifierV2Dev()));
        commitmentVerifier = ICommitmentVerifier(address(new CommitmentVerifierV2Dev()));
        nativeFactory = new PrivacyPoolV2ETHFactory(withdrawVerifier, commitmentVerifier, RELEASE, MANIFEST);
        tokenFactory = new PrivacyPoolV2ERC20Factory(withdrawVerifier, commitmentVerifier, RELEASE, MANIFEST);
    }

    function _native() internal returns (PrivacyPoolV2ETH pool) {
        vm.prank(ALICE);
        return nativeFactory.createPool(PUBLISHER, 0);
    }

    function test_creatorOwnsPoolAndFactoryCannotAdministerIt() public {
        PrivacyPoolV2ETH pool = _native();
        assertEq(pool.owner(), ALICE);
        assertEq(pool.aspPostman(), PUBLISHER);
        assertEq(nativeFactory.creatorOf(address(pool)), ALICE);
        assertEq(address(pool.WITHDRAW_VERIFIER()), address(withdrawVerifier));
        assertEq(address(pool.COMMITMENT_VERIFIER()), address(commitmentVerifier));
        assertEq(nativeFactory.RELEASE_ID(), RELEASE);
        assertEq(nativeFactory.ARTIFACT_MANIFEST_SHA256(), MANIFEST);
        assertEq(nativeFactory.WITHDRAW_VERIFIER_CODE_HASH(), address(withdrawVerifier).codehash);
        vm.expectRevert(PrivacyPoolV2.Unauthorized.selector);
        pool.windDown(); // factory deployer has no rights
        vm.expectRevert(PrivacyPoolV2.Unauthorized.selector);
        vm.prank(address(nativeFactory));
        pool.transferOwnership(BOB);
        vm.expectRevert(PrivacyPoolV2.Unauthorized.selector);
        vm.prank(address(nativeFactory));
        pool.updateASPRoot(1, "unauthorized");
        vm.prank(ALICE);
        pool.transferOwnership(BOB);
        assertEq(pool.owner(), BOB);
        assertEq(nativeFactory.creatorOf(address(pool)), ALICE);
    }

    function test_creationEventIdentifiesActualCreatorAndPool() public {
        address predicted = vm.computeCreateAddress(address(nativeFactory), 1);
        vm.expectEmit(true, true, true, false, address(nativeFactory));
        emit PrivacyPoolV2Factory.PoolCreated(
            predicted, ALICE, 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE, PUBLISHER, 0, 0
        );
        assertEq(address(_native()), predicted);
    }

    function test_permissionlessCreationsHaveSeparateOwnersAndScopes() public {
        PrivacyPoolV2ETH first = _native();
        vm.prank(BOB);
        PrivacyPoolV2ETH second = nativeFactory.createPool(BOB, 123);
        assertEq(second.owner(), BOB);
        assertEq(second.minDeposit(), 123);
        assertNotEq(first.SCOPE(), second.SCOPE());
        vm.expectRevert(PrivacyPoolV2.Unauthorized.selector);
        vm.prank(BOB);
        first.setASPPostman(BOB);
        assertEq(address(nativeFactory).balance, 0);
    }

    function test_evenPoolCreatorCannotWithdrawWithoutAValidProof() public {
        PrivacyPoolV2ETH pool = _native();
        vm.deal(BOB, 1 ether);
        vm.prank(BOB);
        pool.deposit{value: 1 ether}(123, 456);
        vm.prank(PUBLISHER);
        pool.updateASPRoot(1, "local test");
        PrivacyPoolV2.Withdrawal memory w = PrivacyPoolV2.Withdrawal(ALICE, address(0), 0, 0);
        PrivacyPoolV2.Groth16Proof memory proof;
        uint256[6] memory signals =
            [uint256(777), uint256(888), uint256(1 ether), pool.getLastRoot(), uint256(1), pool.computeContext(w)];
        vm.expectRevert(PrivacyPoolV2.InvalidProof.selector);
        vm.prank(ALICE);
        pool.withdraw(w, proof, signals);
        assertEq(address(pool).balance, 1 ether);
        assertFalse(pool.nullifierHashes(888));
    }

    function test_factoriesRefuseETHAndDoNotCreateAFundedPool() public {
        vm.deal(ALICE, 1 ether);
        vm.prank(ALICE);
        (bool ok,) = address(nativeFactory).call{value: 1}(abi.encodeCall(nativeFactory.createPool, (PUBLISHER, 0)));
        assertFalse(ok);
        vm.prank(ALICE);
        (ok,) = address(tokenFactory).call{value: 1}("");
        assertFalse(ok);
        assertEq(address(nativeFactory).balance, 0);
        assertEq(address(tokenFactory).balance, 0);
    }

    function test_rejectsUnidentifiedReleasesAndInvalidVerifiers() public {
        vm.expectRevert(PrivacyPoolV2Factory.InvalidRelease.selector);
        new PrivacyPoolV2ETHFactory(withdrawVerifier, commitmentVerifier, bytes32(0), MANIFEST);
        vm.expectRevert(PrivacyPoolV2Factory.InvalidRelease.selector);
        new PrivacyPoolV2ERC20Factory(withdrawVerifier, commitmentVerifier, RELEASE, bytes32(0));
        vm.expectRevert(PrivacyPoolV2Factory.InvalidVerifier.selector);
        new PrivacyPoolV2ETHFactory(IWithdrawVerifier(BOB), commitmentVerifier, RELEASE, MANIFEST);
        vm.expectRevert(PrivacyPoolV2Factory.InvalidVerifier.selector);
        new PrivacyPoolV2ERC20Factory(
            withdrawVerifier, ICommitmentVerifier(address(withdrawVerifier)), RELEASE, MANIFEST
        );
    }

    function test_changedVerifierBytecodePreventsFurtherPoolCreation() public {
        ERC20TestToken token = new ERC20TestToken();
        vm.etch(address(withdrawVerifier), hex"60006000f3");
        vm.expectRevert(PrivacyPoolV2Factory.VerifierCodeChanged.selector);
        nativeFactory.createPool(PUBLISHER, 0);
        vm.expectRevert(PrivacyPoolV2Factory.VerifierCodeChanged.selector);
        tokenFactory.createPool(address(token), PUBLISHER, 0);
    }

    function test_missingCommitmentVerifierPreventsPoolCreation() public {
        vm.etch(address(commitmentVerifier), hex"");
        vm.expectRevert(PrivacyPoolV2Factory.VerifierCodeChanged.selector);
        nativeFactory.createPool(PUBLISHER, 0);
        ERC20TestToken token = new ERC20TestToken();
        vm.expectRevert(PrivacyPoolV2Factory.VerifierCodeChanged.selector);
        tokenFactory.createPool(address(token), PUBLISHER, 0);
    }

    function test_poolConstructorsStillEnforceRolesAndRanges() public {
        vm.expectRevert("Nonzero publisher required");
        nativeFactory.createPool(address(0), 0);
        vm.expectRevert("Minimum deposit exceeds circuit range");
        nativeFactory.createPool(PUBLISHER, uint256(type(uint128).max) + 1);
        vm.expectRevert(PrivacyPoolV2ERC20.InvalidAsset.selector);
        tokenFactory.createPool(BOB, PUBLISHER, 0);
        ERC20TestToken token = new ERC20TestToken();
        vm.expectRevert(PrivacyPoolV2ERC20.Unauthorized.selector);
        tokenFactory.createPool(address(token), address(0), 0);
        vm.expectRevert(PrivacyPoolV2ERC20.InvalidDepositValue.selector);
        tokenFactory.createPool(address(token), PUBLISHER, uint256(type(uint128).max) + 1);
    }

    function test_tokenDepositsGiveFactoryNoAllowanceOrCustody() public {
        ERC20TestToken token = new ERC20TestToken();
        vm.prank(ALICE);
        PrivacyPoolV2ERC20 pool = tokenFactory.createPool(address(token), PUBLISHER, 100);
        token.mint(BOB, 1_000_000);
        vm.startPrank(BOB);
        token.approve(address(pool), 1_000_000);
        pool.deposit(1_000_000, 123, 456);
        vm.stopPrank();
        assertEq(pool.owner(), ALICE);
        assertEq(pool.ASSET(), address(token));
        assertEq(tokenFactory.creatorOf(address(pool)), ALICE);
        assertEq(token.balanceOf(address(pool)), 1_000_000);
        assertEq(token.balanceOf(address(tokenFactory)), 0);
        assertEq(token.allowance(BOB, address(tokenFactory)), 0);
        assertEq(address(pool.WITHDRAW_VERIFIER()), address(withdrawVerifier));
        vm.expectRevert(PrivacyPoolV2ERC20.Unauthorized.selector);
        pool.windDown();
    }

    /// Mock ownership proofs isolate the depositor gate; real factory proofs are exercised in local E2E.
    function test_creatorCannotBlockDepositorPublicExitByWithholdingASP() public {
        ERC20MockWithdrawVerifier w = new ERC20MockWithdrawVerifier();
        ERC20MockCommitmentVerifier c = new ERC20MockCommitmentVerifier();
        PrivacyPoolV2ERC20Factory factory = new PrivacyPoolV2ERC20Factory(w, c, RELEASE, MANIFEST);
        ERC20TestToken token = new ERC20TestToken();
        vm.prank(ALICE);
        PrivacyPoolV2ERC20 pool = factory.createPool(address(token), PUBLISHER, 0);
        token.mint(BOB, 1_000_000);
        vm.startPrank(BOB);
        token.approve(address(pool), 1_000_000);
        uint256 commitment = pool.deposit(1_000_000, 123, 456);
        vm.stopPrank();
        vm.startPrank(ALICE);
        pool.windDown();
        pool.setASPPostman(address(0));
        vm.stopPrank();
        assertEq(pool.currentASPRoot(), 0);
        uint256 label = PoseidonT3.hash([pool.SCOPE(), uint256(1)]);
        uint256[4] memory signals = [commitment, uint256(123456), uint256(1_000_000), label];
        PrivacyPoolV2ERC20.Groth16Proof memory proof;
        vm.expectRevert(PrivacyPoolV2ERC20.NotDepositor.selector);
        vm.prank(ALICE);
        pool.ragequit(proof, signals);
        vm.prank(BOB);
        pool.ragequit(proof, signals);
        assertEq(token.balanceOf(BOB), 1_000_000);
        assertEq(token.balanceOf(address(pool)), 0);
    }
}
