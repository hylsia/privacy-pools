import { useEffect, useRef, useState } from "react";
import type { Hex } from "viem";
import type { PoolRef } from "./config";
import { POOL_ASSET } from "./config";
import { PRIVATE_FUND_ENABLED } from "@shared/privacy/features";
import { fundingMetadata } from "./privateFundHistory";
import {
  assertFundingPlan,
  createFundingPlan,
  fundingFingerprint,
  getFundingAssets,
  refreshFundingSupport,
  supportedFundingAsset,
  usableAddress,
  type BridgeAsset,
  type FundingIntent,
  type FundingPlan,
  type FundingSubmission,
  type SubmittedFunding,
} from "./privateFund";

export function usePrivateFund(options: {
  enabled: boolean;
  pool: PoolRef | null;
  noteKey: string;
  amountWei: bigint | null;
  feeWei: bigint;
  via: "relayer" | "self";
  minCover?: number;
  notBefore?: number;
}) {
  const { pool, noteKey, amountWei, feeWei, via } = options;
  const enabled = options.enabled && PRIVATE_FUND_ENABLED;
  const [wallet, setWallet] = useState("");
  const [consent, setConsent] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [support, setSupport] = useState<{
    loading: boolean;
    asset?: BridgeAsset;
    error?: string;
  }>({ loading: true });
  const [supportVersion, setSupportVersion] = useState(0);
  const [plan, setPlan] = useState<FundingPlan | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedFunding | null>(null);
  const [now, setNow] = useState(Date.now());
  const mounted = useRef(true);
  const request = useRef<AbortController | null>(null);
  const intent: FundingIntent | null =
    enabled && pool?.asset && noteKey && amountWei && usableAddress(wallet)
      ? {
          chainId: pool.chainId,
          pool: pool.pool,
          poolKey: pool.key,
          token: pool.asset,
          decimals: POOL_ASSET.decimals,
          noteKey,
          amountWei,
          feeWei,
          via,
          wallet,
          minCover: options.minCover ?? 1,
          notBefore: options.notBefore ?? 0,
        }
      : null;
  const fingerprint = intent ? fundingFingerprint(intent) : null;
  // Current render, not the closure that began a long proof or a bridge request.
  const current = useRef({ fingerprint, plan, acknowledged, consent });
  current.current = { fingerprint, plan, acknowledged, consent };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [enabled]);
  useEffect(() => {
    if (!enabled || !pool?.asset) return;
    const controller = new AbortController();
    setSupport({ loading: true });
    getFundingAssets(controller.signal)
      .then(assets =>
        supportedFundingAsset(assets, {
          chainId: pool.chainId,
          token: pool.asset!,
          decimals: POOL_ASSET.decimals,
        })
      )
      .then(asset => {
        if (!controller.signal.aborted) setSupport({ loading: false, asset });
      })
      .catch(err => {
        if (!controller.signal.aborted)
          setSupport({ loading: false, error: (err as Error).message });
      });
    return () => controller.abort();
  }, [enabled, pool?.chainId, pool?.asset, supportVersion]);
  useEffect(() => {
    request.current?.abort();
    setReviewing(false);
    setPlan(null);
    setAcknowledged(false);
    setError(null);
  }, [fingerprint, consent]);

  const review = async () => {
    if (!intent || !consent || support.loading || support.error || submitted)
      return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setReviewing(true);
    setError(null);
    setPlan(null);
    setAcknowledged(false);
    try {
      const result = await createFundingPlan(intent, controller.signal);
      if (
        mounted.current &&
        !controller.signal.aborted &&
        current.current.fingerprint === result.fingerprint &&
        current.current.consent
      )
        setPlan(result);
    } catch (err) {
      if (mounted.current && !controller.signal.aborted)
        setError((err as Error).message);
    } finally {
      if (mounted.current && request.current === controller)
        setReviewing(false);
    }
  };
  const validPlan =
    plan && plan.fingerprint === fingerprint && now < plan.expiresAt
      ? plan
      : null;
  const ready =
    !!validPlan && acknowledged && consent && !reviewing && !submitted;
  const submission = () => {
    const reviewed = validPlan;
    if (!ready || !reviewed)
      throw new Error("Review and confirm the funding destination first.");
    const check = (context: FundingSubmission) => {
      if (
        !mounted.current ||
        !current.current.acknowledged ||
        !current.current.consent ||
        current.current.plan !== reviewed
      ) {
        throw new Error("Funding review was cancelled. Nothing was submitted.");
      }
      assertFundingPlan(reviewed, current.current.fingerprint, context);
    };
    return {
      funding: fundingMetadata(reviewed),
      assertReview: check,
      beforeSubmit: async (context: FundingSubmission) => {
        check(context);
        await refreshFundingSupport(reviewed);
        check(context);
      },
      onSubmitted: (txHash: Hex) => {
        if (mounted.current)
          setSubmitted({ plan: reviewed, txHash, submittedAt: Date.now() });
      },
    };
  };
  return {
    startNew: () => {
      request.current?.abort();
      setSubmitted(null);
      setPlan(null);
      setAcknowledged(false);
      setConsent(false);
      setError(null);
      setWallet("");
      setReviewing(false);
    },
    wallet,
    setWallet,
    consent,
    setConsent,
    acknowledged,
    setAcknowledged,
    support,
    plan: validPlan,
    retrySupport: () => setSupportVersion(version => version + 1),
    expired: !!plan && !validPlan,
    reviewing,
    error,
    review,
    ready,
    recipient: validPlan?.recipient ?? "",
    submission,
    submitted,
  };
}

export type PrivateFundState = ReturnType<typeof usePrivateFund>;
