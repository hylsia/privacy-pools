// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {PrivacyPoolV2ERC20} from "../src/v2/PrivacyPoolV2ERC20.sol";
import {ICommitmentVerifier, IWithdrawVerifier} from "../src/interfaces/IVerifiers.sol";
import {PoseidonT3} from "poseidon-solidity/PoseidonT3.sol";

contract ERC20TestToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint8 public feeMode;
    bool public falseResult;
    bool public paused;
    bool public noReturn;
    address public callback;
    bool public callbackBlocked;
    bool public malformed;
    address public failRecipient;
    function attack(address target, bool badReturn, address failTo) external { callback = target; malformed = badReturn; failRecipient = failTo; }
    function decimals() external pure returns (uint8) { return 6; }
    function symbol() external pure returns (string memory) { return "USDC"; }
    function mint(address to, uint256 amount) external { balanceOf[to] += amount; }
    function configure(uint8 fee, bool result, bool pause, bool emptyReturn) external { feeMode = fee; falseResult = result; paused = pause; noReturn = emptyReturn; }
    function approve(address spender, uint256 amount) external returns (bool) { allowance[msg.sender][spender] = amount; return true; }
    function transfer(address to, uint256 amount) external returns (bool) {
        if (falseResult) return false;
        _move(msg.sender, to, amount);
        if (malformed) assembly { mstore(0, 1) return(31, 1) }
        if (noReturn) assembly { return(0, 0) }
        return true;
    }
    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        if (falseResult) return false;
        require(allowance[from][msg.sender] >= amount, "allowance");
        allowance[from][msg.sender] -= amount;
        _move(from, to, amount);
        if (malformed) assembly { mstore(0, 1) return(31, 1) }
        if (noReturn) assembly { return(0, 0) }
        return true;
    }
    function _move(address from, address to, uint256 amount) internal {
        require(!paused && to != failRecipient, "paused");
        if (callback != address(0)) {
            (bool ok, bytes memory result) = callback.call(abi.encodeWithSignature("deposit(uint256,uint256,uint256)", uint256(1), uint256(2), uint256(3)));
            callbackBlocked = !ok && result.length >= 4 && bytes4(result) == PrivacyPoolV2ERC20.Reentrancy.selector;
            require(callbackBlocked, "callback was not guarded");
        }
        uint256 fee = feeMode == 0 ? 0 : amount / 100;
        balanceOf[from] -= amount + (feeMode == 2 ? fee : 0);
        balanceOf[to] += amount - (feeMode == 1 ? fee : 0);
    }
}
contract ERC20MockWithdrawVerifier is IWithdrawVerifier {
    bool public valid = true;
    function setValid(bool value) external { valid = value; }
    function verifyProof(uint256[2] calldata, uint256[2][2] calldata, uint256[2] calldata, uint256[6] calldata) external view returns (bool) { return valid; }
}
contract ERC20MockCommitmentVerifier is ICommitmentVerifier {
    function verifyProof(uint256[2] calldata, uint256[2][2] calldata, uint256[2] calldata, uint256[4] calldata) external pure returns (bool) { return true; }
}

/// Token accounting and authorization tests use verifier mocks; separate final-key acceptance tests cover proof soundness.
contract PrivacyPoolV2ERC20AccountingTest is Test {
    ERC20TestToken token;
    PrivacyPoolV2ERC20 pool;
    ERC20MockWithdrawVerifier verifier;
    ERC20MockCommitmentVerifier commitmentVerifier;
    address constant DEPOSITOR = address(0xD001);
    address constant RECIPIENT = address(0xA1);
    address constant RELAYER = address(0xF1);
    uint256 constant VALUE = 100_000_000;
    function setUp() public {
        token = new ERC20TestToken();
        verifier = new ERC20MockWithdrawVerifier();
        commitmentVerifier = new ERC20MockCommitmentVerifier();
        pool = new PrivacyPoolV2ERC20(address(token), address(this), address(this), verifier, commitmentVerifier, 0);
        token.mint(DEPOSITOR, 2 * VALUE);
        vm.prank(DEPOSITOR); token.approve(address(pool), type(uint256).max);
    }
    function _deposit() internal returns (uint256 commitment) { vm.prank(DEPOSITOR); return pool.deposit(VALUE, 123, 456); }
    function _withdraw(uint256 fee) internal { _withdraw(fee, bytes4(0)); }
    function _withdraw(uint256 fee, bytes4 expectedError) internal {
        PrivacyPoolV2ERC20.Withdrawal memory w = PrivacyPoolV2ERC20.Withdrawal(RECIPIENT, fee > 0 ? RELAYER : address(0), fee, 0);
        uint256[6] memory signals = [uint256(777), uint256(888), VALUE, pool.getLastRoot(), uint256(999), pool.computeContext(w)];
        pool.updateASPRoot(999, "test fixture");
        if (expectedError != bytes4(0)) vm.expectRevert(expectedError);
        pool.withdraw(w, PrivacyPoolV2ERC20.Groth16Proof([uint256(0), 0], [[uint256(0), 0], [uint256(0), 0]], [uint256(0), 0]), signals);
    }
    function test_tokenAssetBindsScopeAndProtocol() public view {
        assertEq(pool.ASSET(), address(token));
        assertEq(pool.PROTOCOL_VERSION(), "hylsia-pp-v2-erc20");
        uint256 field = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
        assertEq(pool.SCOPE(), uint256(keccak256(abi.encodePacked(address(pool), block.chainid, address(token)))) % field);
        assertTrue(pool.SCOPE() != uint256(keccak256(abi.encodePacked(address(pool), block.chainid, address(0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE)))) % field);
    }
    function test_depositMovesExactSixDecimalUnits() public { _deposit(); assertEq(token.balanceOf(address(pool)), VALUE); assertEq(token.balanceOf(DEPOSITOR), VALUE); assertEq(address(pool).balance, 0); }
    function test_requiresAllowanceAndRollsBackCommitment() public {
        vm.prank(DEPOSITOR); token.approve(address(pool), 0);
        vm.expectRevert(PrivacyPoolV2ERC20.TransferFailed.selector); _deposit();
        assertEq(pool.nonce(), 0); assertEq(token.balanceOf(address(pool)), 0);
    }
    function test_rejectsReceiverTaxWithoutTakingFunds() public { token.configure(1, false, false, false); vm.expectRevert(PrivacyPoolV2ERC20.UnsupportedTokenBehavior.selector); _deposit(); assertEq(token.balanceOf(DEPOSITOR), 2 * VALUE); assertEq(pool.nonce(), 0); }
    function test_rejectsSenderTaxWithoutStrandingFunds() public { token.configure(2, false, false, false); vm.expectRevert(PrivacyPoolV2ERC20.UnsupportedTokenBehavior.selector); _deposit(); assertEq(token.balanceOf(DEPOSITOR), 2 * VALUE); assertEq(pool.nonce(), 0); }
    function test_rejectsFalseTokenReturn() public { token.configure(0, true, false, false); vm.expectRevert(PrivacyPoolV2ERC20.TransferFailed.selector); _deposit(); assertEq(pool.nonce(), 0); }
    function test_supportsEmptySuccessfulTokenReturn() public { token.configure(0, false, false, true); _deposit(); _withdraw(0); assertEq(token.balanceOf(RECIPIENT), VALUE); }
    function test_selfPaidWithdrawalPaysTokenAndNoETH() public { _deposit(); _withdraw(0); assertEq(token.balanceOf(RECIPIENT), VALUE); assertEq(token.balanceOf(address(pool)), 0); }
    function test_feeIsPaidInPoolToken() public { _deposit(); _withdraw(1_000_000); assertEq(token.balanceOf(RECIPIENT), 99_000_000); assertEq(token.balanceOf(RELAYER), 1_000_000); }
    function test_outgoingTaxRevertsSpendAtomically() public { _deposit(); token.configure(1, false, false, false); _withdraw(0, PrivacyPoolV2ERC20.UnsupportedTokenBehavior.selector); assertFalse(pool.nullifierHashes(888)); assertEq(token.balanceOf(address(pool)), VALUE); }
    function test_pausedTokenRevertsSpendAtomically() public { _deposit(); token.configure(0, false, true, false); _withdraw(0, PrivacyPoolV2ERC20.TransferFailed.selector); assertFalse(pool.nullifierHashes(888)); assertEq(token.balanceOf(address(pool)), VALUE); }
    function test_invalidProofDoesNotMoveTokens() public { _deposit(); verifier.setValid(false); _withdraw(0, PrivacyPoolV2ERC20.InvalidProof.selector); assertEq(token.balanceOf(address(pool)), VALUE); }
    function test_originalDepositorCanExitAfterWindDown() public {
        uint256 commitment = _deposit(); uint256 label = PoseidonT3.hash([pool.SCOPE(), uint256(1)]);
        pool.windDown();
        uint256[4] memory signals = [commitment, uint256(123456), VALUE, label];
        PrivacyPoolV2ERC20.Groth16Proof memory proof;
        vm.prank(DEPOSITOR); pool.ragequit(proof, signals);
        assertEq(token.balanceOf(DEPOSITOR), 2 * VALUE); assertEq(token.balanceOf(address(pool)), 0);
    }
    function test_transferFromCallbackCannotReenter() public { token.attack(address(pool), false, address(0)); _deposit(); assertTrue(token.callbackBlocked()); assertEq(pool.nonce(), 1); }
    function test_transferCallbackCannotReenter() public { _deposit(); token.attack(address(pool), false, address(0)); _withdraw(0); assertTrue(token.callbackBlocked()); assertEq(token.balanceOf(RECIPIENT), VALUE); }
    function test_malformedReturnRollsBackDeposit() public { token.attack(address(0), true, address(0)); vm.expectRevert(); _deposit(); assertEq(pool.nonce(), 0); assertEq(token.balanceOf(DEPOSITOR), 2 * VALUE); }
    function test_secondFeeTransferFailureRollsBackRecipientAndNullifier() public { _deposit(); token.attack(address(0), false, RELAYER); _withdraw(1_000_000, PrivacyPoolV2ERC20.TransferFailed.selector); assertEq(token.balanceOf(RECIPIENT), 0); assertEq(token.balanceOf(address(pool)), VALUE); assertFalse(pool.nullifierHashes(888)); }
    function test_refusesNativeETH() public { vm.deal(address(this), 1 ether); (bool ok,) = address(pool).call{value: 1 ether}(""); assertFalse(ok); }
    function test_refusesInvalidAssetAndConstructorRanges() public {
        vm.expectRevert(PrivacyPoolV2ERC20.InvalidAsset.selector); new PrivacyPoolV2ERC20(address(1), address(this), address(this), verifier, commitmentVerifier, 0);
        vm.expectRevert(PrivacyPoolV2ERC20.InvalidDepositValue.selector); new PrivacyPoolV2ERC20(address(token), address(this), address(this), verifier, commitmentVerifier, uint256(type(uint128).max) + 1);
        vm.expectRevert(PrivacyPoolV2ERC20.Unauthorized.selector); new PrivacyPoolV2ERC20(address(token), address(this), address(0), verifier, commitmentVerifier, 0);
    }
}
