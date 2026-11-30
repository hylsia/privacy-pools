// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @dev These tuple layouts match the Aztec v6 Inbox/Outbox interfaces.
library AztecPortalMessages {
    struct L2Actor {
        bytes32 actor;
        uint256 version;
    }

    struct L1Actor {
        address actor;
        uint256 chainId;
    }

    struct L2ToL1Msg {
        L2Actor sender;
        L1Actor recipient;
        bytes32 content;
    }
}

interface IAztecPortalRollup {
    function getInbox() external view returns (address);
    function getOutbox() external view returns (address);
    function getVersion() external view returns (uint256);
}

interface IAztecPortalInbox {
    function sendL2Message(AztecPortalMessages.L2Actor calldata recipient, bytes32 content, bytes32 secretHash)
        external
        returns (bytes32, uint256);
}

interface IAztecPortalOutbox {
    function VERSION() external view returns (uint256);
    function ROLLUP() external view returns (address);
    function consume(
        AztecPortalMessages.L2ToL1Msg calldata message,
        uint256 epoch,
        uint256 numCheckpointsInEpoch,
        uint256 leafIndex,
        bytes32[] calldata path
    ) external;
}

interface IAztecPortalToken {
    function balanceOf(address account) external view returns (uint256);
}

/**
 * @notice ERC20 portal compatible with Aztec v6 TokenBridge's mint/withdraw message format.
 * @dev The rollup and token are immutable. The initializer sets the L2 bridge ONCE, then loses that authority.
 *      No owner, upgrade, pause, sweep, arbitrary call, fee withdrawal or emergency withdrawal exists.
 *      This is new, unaudited code. Deployment alone does not validate the paired Noir contract or a funding route.
 */
contract HylsiaAztecTokenPortal {
    uint256 private constant FIELD_MODULUS =
        21888242871839275222246405745257275088548364400416034343698204186575808495617;
    address public immutable underlying;
    address public immutable rollup;
    address public immutable inbox;
    address public immutable outbox;
    uint256 public immutable rollupVersion;
    address public initializer;
    bytes32 public l2Bridge;
    uint256 private entered;

    error InvalidConfiguration();
    error UnauthorizedInitialization();
    error NotInitialized();
    error InvalidDeposit();
    error InvalidWithdrawal();
    error TokenTransferFailed();
    error ReentrantCall();

    event BridgeInitialized(bytes32 indexed bridge);
    event DepositToAztecPrivate(uint256 amount, bytes32 secretHashForL2MessageConsumption, bytes32 key, uint256 index);
    event WithdrawalClaimed(address indexed recipient, uint256 amount, uint256 epoch, uint256 leafIndex);

    constructor(address token_, address rollup_, address initializer_) {
        if (token_.code.length == 0 || rollup_.code.length == 0 || initializer_ == address(0)) {
            revert InvalidConfiguration();
        }
        address inbox_ = IAztecPortalRollup(rollup_).getInbox();
        address outbox_ = IAztecPortalRollup(rollup_).getOutbox();
        uint256 version_ = IAztecPortalRollup(rollup_).getVersion();
        if (
            inbox_.code.length == 0 || outbox_.code.length == 0 || version_ == 0
                || IAztecPortalOutbox(outbox_).VERSION() != version_ || IAztecPortalOutbox(outbox_).ROLLUP() != rollup_
        ) {
            revert InvalidConfiguration();
        }
        underlying = token_;
        rollup = rollup_;
        inbox = inbox_;
        outbox = outbox_;
        rollupVersion = version_;
        initializer = initializer_;
    }

    modifier nonReentrant() {
        if (entered != 0) revert ReentrantCall();
        entered = 1;
        _;
        entered = 0;
    }

    /// @notice One-shot pairing allows the L2 bridge to include this already-deployed portal in its constructor.
    function initialize(bytes32 bridge) external {
        if (msg.sender != initializer || initializer == address(0)) revert UnauthorizedInitialization();
        if (bridge == bytes32(0) || uint256(bridge) >= FIELD_MODULUS) revert InvalidConfiguration();
        l2Bridge = bridge;
        initializer = address(0);
        emit BridgeInitialized(bridge);
    }

    /// @notice Lock an exact amount and publish a private-mint message. Claims stay in the user's Aztec wallet.
    function depositToAztecPrivate(uint256 amount, bytes32 secretHash)
        external
        nonReentrant
        returns (bytes32 key, uint256 index)
    {
        if (l2Bridge == bytes32(0)) revert NotInitialized();
        if (
            amount == 0 || amount > type(uint128).max || secretHash == bytes32(0)
                || uint256(secretHash) >= FIELD_MODULUS
        ) {
            revert InvalidDeposit();
        }
        uint256 beforeBalance = IAztecPortalToken(underlying).balanceOf(address(this));
        safeTokenCall(
            abi.encodeWithSignature("transferFrom(address,address,uint256)", msg.sender, address(this), amount)
        );
        uint256 afterBalance = IAztecPortalToken(underlying).balanceOf(address(this));
        if (afterBalance < beforeBalance || afterBalance - beforeBalance != amount) revert InvalidDeposit();
        bytes32 content = sha256ToField(abi.encodeWithSignature("mint_to_private(uint256)", amount));
        (key, index) = IAztecPortalInbox(inbox)
            .sendL2Message(AztecPortalMessages.L2Actor(l2Bridge, rollupVersion), content, secretHash);
        emit DepositToAztecPrivate(amount, secretHash, key, index);
    }

    /// @notice Consume a proven message and send the exact amount directly to its bound recipient.
    /// @param withCaller Set false for permissionless submission; the L2 message must also bind caller_on_l1=0.
    function withdraw(
        address recipient,
        uint256 amount,
        bool withCaller,
        uint256 epoch,
        uint256 numCheckpointsInEpoch,
        uint256 leafIndex,
        bytes32[] calldata path
    ) external nonReentrant {
        if (l2Bridge == bytes32(0)) revert NotInitialized();
        if (recipient == address(0) || recipient == address(this) || amount == 0 || amount > type(uint128).max) {
            revert InvalidWithdrawal();
        }
        bytes32 content = sha256ToField(
            abi.encodeWithSignature(
                "withdraw(address,uint256,address)", recipient, amount, withCaller ? msg.sender : address(0)
            )
        );
        IAztecPortalOutbox(outbox)
            .consume(
                AztecPortalMessages.L2ToL1Msg({
                sender: AztecPortalMessages.L2Actor(l2Bridge, rollupVersion),
                recipient: AztecPortalMessages.L1Actor(address(this), block.chainid),
                content: content
            }),
                epoch,
                numCheckpointsInEpoch,
                leafIndex,
                path
            );
        uint256 beforeBalance = IAztecPortalToken(underlying).balanceOf(recipient);
        safeTokenCall(abi.encodeWithSignature("transfer(address,uint256)", recipient, amount));
        uint256 afterBalance = IAztecPortalToken(underlying).balanceOf(recipient);
        if (afterBalance < beforeBalance || afterBalance - beforeBalance != amount) revert TokenTransferFailed();
        emit WithdrawalClaimed(recipient, amount, epoch, leafIndex);
    }

    function safeTokenCall(bytes memory data) private {
        (bool success, bytes memory result) = underlying.call(data);
        if (!success || (result.length != 0 && (result.length != 32 || !abi.decode(result, (bool))))) {
            revert TokenTransferFailed();
        }
    }

    function sha256ToField(bytes memory data) private pure returns (bytes32) {
        return bytes32(bytes.concat(new bytes(1), bytes31(sha256(data))));
    }
}
