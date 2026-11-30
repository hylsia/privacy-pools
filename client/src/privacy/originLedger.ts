/** Minimal local single-use ledger. No certificate, signature or raw nonce is persisted. */
import { keccak256, toBytes } from "viem";
import {
  OriginError,
  validateOriginChallenge,
  type OriginChallenge,
} from "@shared/privacy/originCertificate";
import type { OriginNonceLedger } from "@shared/privacy/originVerification";

const KEY = "hylsia.origin.accepted-nonces.v1";
export function browserOriginLedger(): OriginNonceLedger {
  return {
    consume: async (challenge: OriginChallenge) => {
      if (!navigator.locks)
        throw new OriginError(
          "incomplete",
          "This browser needs Web Locks to accept a nonce atomically. Use a supported browser over HTTPS."
        );
      try {
        return await navigator.locks.request(KEY, () => {
          validateOriginChallenge(challenge);
          const raw = localStorage.getItem(KEY);
          const entries: unknown = raw === null ? {} : JSON.parse(raw);
          if (
            !entries ||
            typeof entries !== "object" ||
            Array.isArray(entries) ||
            Object.entries(entries).some(
              ([k, v]) =>
                !/^0x[0-9a-f]{64}$/.test(k) || !Number.isSafeInteger(v)
            )
          )
            throw new Error("Invalid ledger");
          const ledger = entries as Record<string, number>;
          const digest = keccak256(
            toBytes(JSON.stringify([challenge.verifierId, challenge.nonce]))
          );
          if (Object.hasOwn(ledger, digest)) return false;
          const time = Math.floor(Date.now() / 1000);
          for (const [key, expiry] of Object.entries(ledger))
            if (expiry + 60 < time) delete ledger[key];
          ledger[digest] = Number(challenge.expiresAt);
          localStorage.setItem(KEY, JSON.stringify(ledger));
          if (localStorage.getItem(KEY) !== JSON.stringify(ledger))
            throw new Error("Ledger not saved");
          return true;
        });
      } catch (e) {
        if (e instanceof OriginError) throw e;
        throw new OriginError(
          "incomplete",
          "The local nonce ledger is unavailable or damaged. No verified acceptance was issued."
        );
      }
    },
  };
}
