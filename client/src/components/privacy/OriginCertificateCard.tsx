import { useLocation } from "wouter";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import {
  collectOriginCandidates,
  stageOriginCandidates,
} from "@/privacy/originHandoff";
import { Button } from "@/components/ui/button";
import { CARD } from "./ui";
import { ORIGIN_CREATE_PATH, ORIGIN_VERIFY_PATH } from "@/areas";

export default function OriginCertificateCard() {
  const privacy = usePrivacy();
  const [, navigate] = useLocation();
  const open = privacy.vault.status === "unlocked";
  const candidates = open ? collectOriginCandidates(privacy) : [];
  return (
    <section
      className={`${CARD} space-y-3 p-4 sm:p-6`}
      aria-label="Funds origin certificate"
    >
      <div>
        <h2 className="text-base font-semibold">Funds origin certificate</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          For Ethereum USDC private withdrawals: show historical association-set
          acceptance without disclosing your selected deposit or note secrets.
        </p>
      </div>
      <p className="text-xs text-muted-foreground">
        This does not prove that funds are absolutely clean. A signature from
        the withdrawal recipient is required; public exits (ragequit) do not
        qualify.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!open || privacy.busy || !candidates.length}
          onClick={() => {
            if (!privacy.lock()) return;
            stageOriginCandidates(candidates);
            navigate(ORIGIN_CREATE_PATH);
          }}
        >
          Create funds origin certificate
        </Button>
        <Button
          variant="outline"
          disabled={privacy.busy}
          onClick={() => {
            if (!privacy.lock()) return;
            navigate(ORIGIN_VERIFY_PATH);
          }}
        >
          Verify a certificate
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {!open
          ? "Unlock your USDC vault to find your withdrawals."
          : !candidates.length
            ? "No confirmed Ethereum USDC private withdrawals were found in this vault's activity or local rediscovery."
            : `${candidates.length} withdrawal(s) found locally. Opening the certificate page locks your vault and stops its background services.`}
      </p>
    </section>
  );
}
