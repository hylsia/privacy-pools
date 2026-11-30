// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {HylsiaAztecTokenPortal, AztecPortalMessages} from "../src/aztec/HylsiaAztecTokenPortal.sol";

/// @dev Messaging fixtures only. Actual Aztec v6 Outbox compatibility is checked by the local Node/Anvil acceptance.
contract PortalInboxFixture {
    bytes32 public content;
    bytes32 public secretHash;
    bytes32 public bridge;
    uint256 public version;

    function sendL2Message(AztecPortalMessages.L2Actor calldata actor, bytes32 content_, bytes32 secretHash_)
        external
        returns (bytes32, uint256)
    {
        bridge = actor.actor;
        version = actor.version;
        content = content_;
        secretHash = secretHash_;
        return (bytes32(uint256(123)), 7);
    }
}

contract PortalOutboxFixture {
    address public ROLLUP;
    uint256 public constant VERSION = 679261766;
    bytes32 public expectedContent;
    bool public consumed;
    bool public reject;

    constructor(address rollup_) {
        ROLLUP = rollup_;
    }

    function expectContent(bytes32 content_) external {
        expectedContent = content_;
        consumed = false;
    }

    function setReject(bool value) external {
        reject = value;
    }

    function consume(AztecPortalMessages.L2ToL1Msg calldata message, uint256, uint256, uint256, bytes32[] calldata)
        external
    {
        require(!reject && !consumed && message.content == expectedContent, "invalid proof");
        require(message.recipient.actor == msg.sender && message.recipient.chainId == block.chainid, "recipient");
        require(message.sender.version == VERSION, "version");
        consumed = true;
    }
}

contract PortalRollupFixture {
    address public inbox;
    address public outbox;

    function configure(address inbox_, address outbox_) external {
        inbox = inbox_;
        outbox = outbox_;
    }

    function getInbox() external view returns (address) {
        return inbox;
    }

    function getOutbox() external view returns (address) {
        return outbox;
    }

    function getVersion() external pure returns (uint256) {
        return 679261766;
    }

    /// @dev Local acceptance only: simulates a proven epoch root without running an Aztec prover.
    function insertRoot(uint256 epoch, uint256 checkpoints, bytes32 root) external {
        (bool ok,) = outbox.call(abi.encodeWithSignature("insert(uint256,uint256,bytes32)", epoch, checkpoints, root));
        require(ok, "root insert failed");
    }
}

contract PortalTokenFixture {
    uint8 public constant decimals = 6;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    bool public fee;
    bool public refuse;
    address public callback;
    bool public callbackBlocked;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function setFee(bool value) external {
        fee = value;
    }

    function setRefuse(bool value) external {
        refuse = value;
    }

    function setCallback(address target) external {
        callback = target;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(allowance[from][msg.sender] >= amount, "allowance");
        allowance[from][msg.sender] -= amount;
        return move(from, to, amount);
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        return move(msg.sender, to, amount);
    }

    function move(address from, address to, uint256 amount) private returns (bool) {
        if (refuse) return false;
        if (callback != address(0)) {
            (bool ok,) =
                callback.call(abi.encodeWithSignature("depositToAztecPrivate(uint256,bytes32)", 1, bytes32(uint256(1))));
            callbackBlocked = !ok;
        }
        balanceOf[from] -= amount;
        balanceOf[to] += fee ? amount - 1 : amount;
        return true;
    }
}

contract HylsiaAztecTokenPortalTest is Test {
    HylsiaAztecTokenPortal portal;
    PortalTokenFixture token;
    PortalRollupFixture rollup;
    PortalInboxFixture inbox;
    PortalOutboxFixture outbox;
    bytes32 constant BRIDGE = bytes32(uint256(12345));
    bytes32 constant SECRET_HASH = bytes32(uint256(9876));
    address constant RECIPIENT = address(0xB0B);
    uint256 constant AMOUNT = 10_000_000;

    function setUp() public {
        token = new PortalTokenFixture();
        rollup = new PortalRollupFixture();
        inbox = new PortalInboxFixture();
        outbox = new PortalOutboxFixture(address(rollup));
        rollup.configure(address(inbox), address(outbox));
        portal = new HylsiaAztecTokenPortal(address(token), address(rollup), address(this));
        token.mint(address(this), 100 * AMOUNT);
        token.approve(address(portal), type(uint256).max);
    }

    function lockBridge() private {
        portal.initialize(BRIDGE);
    }

    function hashToField(bytes memory data) private pure returns (bytes32) {
        return bytes32(bytes.concat(new bytes(1), bytes31(sha256(data))));
    }

    function approveExit(address recipient, uint256 amount, address caller) private {
        outbox.expectContent(
            hashToField(abi.encodeWithSignature("withdraw(address,uint256,address)", recipient, amount, caller))
        );
    }

    function claim(address recipient, uint256 amount, bool withCaller) private {
        portal.withdraw(recipient, amount, withCaller, 42, 7, 0, new bytes32[](0));
    }

    function test_BridgePairingIsAuthorizedAndIrreversible() public {
        vm.prank(RECIPIENT);
        vm.expectRevert(HylsiaAztecTokenPortal.UnauthorizedInitialization.selector);
        portal.initialize(BRIDGE);
        lockBridge();
        assertEq(portal.l2Bridge(), BRIDGE);
        assertEq(portal.initializer(), address(0));
        vm.expectRevert(HylsiaAztecTokenPortal.UnauthorizedInitialization.selector);
        portal.initialize(bytes32(uint256(99)));
    }

    function test_RejectsInvalidBridgeBeforeLocking() public {
        vm.expectRevert(HylsiaAztecTokenPortal.InvalidConfiguration.selector);
        portal.initialize(bytes32(0));
        vm.expectRevert(HylsiaAztecTokenPortal.InvalidConfiguration.selector);
        portal.initialize(bytes32(type(uint256).max));
        assertEq(portal.initializer(), address(this));
    }

    function test_NoDepositsOrWithdrawalsBeforePairing() public {
        vm.expectRevert(HylsiaAztecTokenPortal.NotInitialized.selector);
        portal.depositToAztecPrivate(AMOUNT, SECRET_HASH);
        vm.expectRevert(HylsiaAztecTokenPortal.NotInitialized.selector);
        claim(RECIPIENT, AMOUNT, false);
        assertEq(token.balanceOf(address(portal)), 0);
    }

    function test_PrivateDepositLocksExactAmountAndMatchesV6Message() public {
        lockBridge();
        (bytes32 key, uint256 index) = portal.depositToAztecPrivate(AMOUNT, SECRET_HASH);
        assertEq(key, bytes32(uint256(123)));
        assertEq(index, 7);
        assertEq(token.balanceOf(address(portal)), AMOUNT);
        assertEq(inbox.bridge(), BRIDGE);
        assertEq(inbox.version(), 679261766);
        assertEq(inbox.secretHash(), SECRET_HASH);
        assertEq(inbox.content(), hashToField(abi.encodeWithSignature("mint_to_private(uint256)", AMOUNT)));
    }

    function test_PermissionlessClaimSendsDirectlyToBoundRecipientAndCannotReplay() public {
        lockBridge();
        portal.depositToAztecPrivate(AMOUNT, SECRET_HASH);
        approveExit(RECIPIENT, AMOUNT, address(0));
        vm.prank(address(0xCA11));
        claim(RECIPIENT, AMOUNT, false);
        assertEq(token.balanceOf(RECIPIENT), AMOUNT);
        assertEq(token.balanceOf(address(0xCA11)), 0);
        assertEq(token.balanceOf(address(portal)), 0);
        vm.expectRevert("invalid proof");
        claim(RECIPIENT, AMOUNT, false);
    }

    function test_DeployerCannotRedirectWithdrawalsOrBypassProof() public {
        lockBridge();
        portal.depositToAztecPrivate(AMOUNT, SECRET_HASH);
        approveExit(RECIPIENT, AMOUNT, address(0));
        vm.expectRevert("invalid proof");
        claim(address(this), AMOUNT, false);
        vm.expectRevert("invalid proof");
        claim(RECIPIENT, AMOUNT - 1, false);
        outbox.setReject(true);
        vm.expectRevert("invalid proof");
        claim(RECIPIENT, AMOUNT, false);
        assertEq(token.balanceOf(address(portal)), AMOUNT);
    }

    function test_CallerBoundWithdrawalOnlyAcceptsBoundCaller() public {
        lockBridge();
        portal.depositToAztecPrivate(AMOUNT, SECRET_HASH);
        approveExit(RECIPIENT, AMOUNT, RECIPIENT);
        vm.expectRevert("invalid proof");
        claim(RECIPIENT, AMOUNT, true);
        vm.prank(RECIPIENT);
        claim(RECIPIENT, AMOUNT, true);
        assertEq(token.balanceOf(RECIPIENT), AMOUNT);
    }

    function test_InvalidAmountsAndSecretHashesDoNotMoveTokens() public {
        lockBridge();
        vm.expectRevert(HylsiaAztecTokenPortal.InvalidDeposit.selector);
        portal.depositToAztecPrivate(0, SECRET_HASH);
        vm.expectRevert(HylsiaAztecTokenPortal.InvalidDeposit.selector);
        portal.depositToAztecPrivate(AMOUNT, bytes32(0));
        vm.expectRevert(HylsiaAztecTokenPortal.InvalidDeposit.selector);
        portal.depositToAztecPrivate(type(uint256).max, SECRET_HASH);
        vm.expectRevert(HylsiaAztecTokenPortal.InvalidWithdrawal.selector);
        claim(address(0), AMOUNT, false);
        vm.expectRevert(HylsiaAztecTokenPortal.InvalidWithdrawal.selector);
        claim(RECIPIENT, 0, false);
        assertEq(token.balanceOf(address(portal)), 0);
    }

    function test_FalseReturningAndFeeOnTransferTokensRollback() public {
        lockBridge();
        token.setRefuse(true);
        vm.expectRevert(HylsiaAztecTokenPortal.TokenTransferFailed.selector);
        portal.depositToAztecPrivate(AMOUNT, SECRET_HASH);
        token.setRefuse(false);
        token.setFee(true);
        vm.expectRevert(HylsiaAztecTokenPortal.InvalidDeposit.selector);
        portal.depositToAztecPrivate(AMOUNT, SECRET_HASH);
        assertEq(token.balanceOf(address(portal)), 0);
        token.setFee(false);
        portal.depositToAztecPrivate(AMOUNT, SECRET_HASH);
        approveExit(RECIPIENT, AMOUNT, address(0));
        token.setFee(true);
        vm.expectRevert(HylsiaAztecTokenPortal.TokenTransferFailed.selector);
        claim(RECIPIENT, AMOUNT, false);
        assertFalse(outbox.consumed());
        assertEq(token.balanceOf(address(portal)), AMOUNT);
        assertEq(token.balanceOf(RECIPIENT), 0);
    }

    function test_TokenCallbacksCannotReenterDepositOrWithdrawal() public {
        lockBridge();
        token.setCallback(address(portal));
        portal.depositToAztecPrivate(AMOUNT, SECRET_HASH);
        assertTrue(token.callbackBlocked());
        approveExit(RECIPIENT, AMOUNT, address(0));
        claim(RECIPIENT, AMOUNT, false);
        assertTrue(token.callbackBlocked());
    }

    function test_NoAdminSweepPauseUpgradeOrArbitraryCall() public {
        lockBridge();
        portal.depositToAztecPrivate(AMOUNT, SECRET_HASH);
        (bool sweep,) =
            address(portal).call(abi.encodeWithSignature("sweep(address,address)", address(token), address(this)));
        (bool pause,) = address(portal).call(abi.encodeWithSignature("pause()"));
        (bool upgrade,) = address(portal).call(abi.encodeWithSignature("upgradeTo(address)", address(this)));
        (bool execute,) = address(portal).call(abi.encodeWithSignature("execute(address,bytes)", address(token), hex""));
        assertFalse(sweep);
        assertFalse(pause);
        assertFalse(upgrade);
        assertFalse(execute);
        assertEq(token.balanceOf(address(portal)), AMOUNT);
    }
}
