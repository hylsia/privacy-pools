// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {PrivacyPoolV2ERC20} from "../src/v2/PrivacyPoolV2ERC20.sol";
import {IWithdrawVerifier,ICommitmentVerifier} from "../src/interfaces/IVerifiers.sol";
import {WithdrawVerifierV2ETH} from "./final-verifiers/WithdrawVerifierV2ETH.sol";
import {CommitmentVerifierV2ETH} from "./final-verifiers/CommitmentVerifierV2ETH.sol";
import {ERC20TestToken} from "./PrivacyPoolV2ERC20.t.sol";

/// Actual FINAL Groth16 keys and token-scoped six-decimal fixtures; never contacts a public chain.
abstract contract ERC20FinalKeyFixture is Test {
    string json;
    ERC20TestToken token;
    PrivacyPoolV2ERC20 pool;
    WithdrawVerifierV2ETH withdrawalVerifier;
    CommitmentVerifierV2ETH commitmentVerifier;
    function _fixture() internal pure virtual returns (string memory);
    function setUp() public {
        vm.chainId(31337);
        json=vm.readFile(_fixture());
        address asset=vm.parseJsonAddress(json,".asset");
        ERC20TestToken template=new ERC20TestToken();
        vm.etch(asset,address(template).code);token=ERC20TestToken(asset);
        withdrawalVerifier=new WithdrawVerifierV2ETH();commitmentVerifier=new CommitmentVerifierV2ETH();
        vm.prank(0x1111111111111111111111111111111111111111);
        pool=new PrivacyPoolV2ERC20(asset,address(this),address(this),IWithdrawVerifier(address(withdrawalVerifier)),ICommitmentVerifier(address(commitmentVerifier)),0);
        assertEq(address(pool),vm.parseJsonAddress(json,".pool"));
        assertEq(pool.SCOPE(),vm.parseJsonUint(json,".scope"));
        assertEq(pool.ASSET(),asset);assertEq(pool.PROTOCOL_VERSION(),"hylsia-pp-v2-erc20");
    }
    function _proof(string memory key) internal view returns (PrivacyPoolV2ERC20.Groth16Proof memory p) {
        uint256[] memory a=vm.parseJsonUintArray(json,string.concat(key,".pA"));
        uint256[] memory b=vm.parseJsonUintArray(json,string.concat(key,".pB"));
        uint256[] memory c=vm.parseJsonUintArray(json,string.concat(key,".pC"));
        p.pA=[a[0],a[1]];p.pB=[[b[0],b[1]],[b[2],b[3]]];p.pC=[c[0],c[1]];
    }
    function _withdrawal(string memory key) internal view returns(PrivacyPoolV2ERC20.Withdrawal memory w,uint256[6] memory ps) {
        w=PrivacyPoolV2ERC20.Withdrawal(vm.parseJsonAddress(json,string.concat(key,".withdrawal.recipient")),vm.parseJsonAddress(json,string.concat(key,".withdrawal.relayer")),vm.parseJsonUint(json,string.concat(key,".withdrawal.fee")),vm.parseJsonUint(json,string.concat(key,".withdrawal.deadline")));
        uint256[] memory a=vm.parseJsonUintArray(json,string.concat(key,".pubSignals"));for(uint256 i;i<6;i++)ps[i]=a[i];
    }
    function _exit(string memory key) internal view returns(uint256[4] memory ps) {
        uint256[] memory a=vm.parseJsonUintArray(json,string.concat(key,".pubSignals"));for(uint256 i;i<4;i++)ps[i]=a[i];
    }
    function _deposit(uint256 i) internal {
        string memory key=string.concat(".deposits[",vm.toString(i),"]");
        address depositor=address(uint160(0xD000+i));uint256 value=vm.parseJsonUint(json,string.concat(key,".value"));
        token.mint(depositor,value);vm.startPrank(depositor);token.approve(address(pool),value);
        uint256 commitment=pool.deposit(value,vm.parseJsonUint(json,string.concat(key,".precommitment")),vm.parseJsonUint(json,string.concat(key,".recoveryNonce")));
        vm.stopPrank();assertEq(commitment,vm.parseJsonUint(json,string.concat(key,".commitment")));
    }
    function _ready() internal {for(uint256 i;i<3;i++)_deposit(i);assertEq(pool.getLastRoot(),vm.parseJsonUint(json,".stateRootAfterDeposits"));pool.updateASPRoot(vm.parseJsonUint(json,".aspRoot"),"final-key token-scoped local acceptance");}
    function _spend(string memory key) internal {(PrivacyPoolV2ERC20.Withdrawal memory w,uint256[6] memory ps)=_withdrawal(key);pool.withdraw(w,_proof(key),ps);}
    function test_realProofsSupportIndependentDuplicateDepositsAndPartialChange() public {
        _ready();_spend(".withdraw0");_spend(".withdraw1");_spend(".withdrawChange0");_spend(".withdrawChange1");
        assertEq(token.balanceOf(address(pool)),500_000);assertEq(token.balanceOf(address(0xa1)),1_960_000);assertEq(token.balanceOf(address(0xf1)),40_000);
        assertEq(address(pool).balance,0);
    }
    function test_realCopiedDepositCannotStrandOriginalPublicExit() public {
        _ready();_spend(".withdraw0");
        vm.prank(address(0xD001));pool.ragequit(_proof(".ragequit1"),_exit(".ragequit1"));
        assertEq(token.balanceOf(address(0xD001)),1_000_000);assertEq(token.balanceOf(address(pool)),1_100_000);
    }
    function test_realChangeNoteRetainsPublicExitAfterWindDown() public {
        _ready();_spend(".withdraw0");pool.windDown();
        vm.prank(address(0xD000));pool.ragequit(_proof(".ragequitChange0"),_exit(".ragequitChange0"));
        assertEq(token.balanceOf(address(0xD000)),600_000);assertEq(token.balanceOf(address(pool)),1_500_000);
    }
    function test_realNoteCannotUseBothExitPaths() public {
        _ready();_spend(".withdraw0");PrivacyPoolV2ERC20.Groth16Proof memory p=_proof(".ragequit0");uint256[4] memory ps=_exit(".ragequit0");
        vm.expectRevert(PrivacyPoolV2ERC20.NullifierAlreadySpent.selector);vm.prank(address(0xD000));pool.ragequit(p,ps);
    }
    function test_realProofCannotChangeRecipientOrPool() public {
        _ready();(PrivacyPoolV2ERC20.Withdrawal memory w,uint256[6] memory ps)=_withdrawal(".withdraw0");PrivacyPoolV2ERC20.Groth16Proof memory p=_proof(".withdraw0");
        address recipient=w.recipient;w.recipient=address(0xdead);
        vm.expectRevert(PrivacyPoolV2ERC20.ContextMismatch.selector);pool.withdraw(w,p,ps);w.recipient=recipient;
        PrivacyPoolV2ERC20 other=new PrivacyPoolV2ERC20(address(token),address(this),address(this),IWithdrawVerifier(address(withdrawalVerifier)),ICommitmentVerifier(address(commitmentVerifier)),0);
        vm.expectRevert(PrivacyPoolV2ERC20.ContextMismatch.selector);other.withdraw(w,p,ps);
    }
    function test_all46PublicInputMutationsRejectedByActualFinalVerifiers() public view {
        string[5] memory withdrawals=[string(".withdraw1FromDeposits"),".withdraw0",".withdraw1",".withdrawChange0",".withdrawChange1"];
        for(uint256 n;n<5;n++) {
            PrivacyPoolV2ERC20.Groth16Proof memory p=_proof(withdrawals[n]);(,uint256[6] memory ps)=_withdrawal(withdrawals[n]);
            assertTrue(withdrawalVerifier.verifyProof(p.pA,p.pB,p.pC,ps));
            for(uint256 i;i<6;i++){ps[i]++;assertFalse(withdrawalVerifier.verifyProof(p.pA,p.pB,p.pC,ps));ps[i]--;}
        }
        string[4] memory exits=[string(".ragequit0"),".ragequit1",".ragequit2",".ragequitChange0"];
        for(uint256 n;n<4;n++) {
            PrivacyPoolV2ERC20.Groth16Proof memory p=_proof(exits[n]);uint256[4] memory ps=_exit(exits[n]);
            assertTrue(commitmentVerifier.verifyProof(p.pA,p.pB,p.pC,ps));
            for(uint256 i;i<4;i++){ps[i]++;assertFalse(commitmentVerifier.verifyProof(p.pA,p.pB,p.pC,ps));ps[i]--;}
        }
    }
}
contract RobinhoodUSDGFinalKeysTest is ERC20FinalKeyFixture { function _fixture() internal pure override returns(string memory){return "test/fixtures/erc20/robinhood-usdg.json";} }
contract EthereumUSDCFinalKeysTest is ERC20FinalKeyFixture { function _fixture() internal pure override returns(string memory){return "test/fixtures/erc20/ethereum-usdc.json";} }
contract EthereumUSDGFinalKeysTest is ERC20FinalKeyFixture { function _fixture() internal pure override returns(string memory){return "test/fixtures/erc20/ethereum-usdg.json";} }
