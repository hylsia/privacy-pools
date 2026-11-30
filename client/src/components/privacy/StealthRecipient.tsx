import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  generateStealthDestination,
  stealthMetaAddressFromInput,
  stealthPaymentPacket,
  type StealthPaymentPacket,
} from "@shared/privacy/stealth";
import {
  DEFAULT_STEALTH_SCOPE,
  stealthScope,
  type StealthScopeId,
} from "@shared/privacy/stealthScopes";

export interface StealthRecipientChoice {
  packet: StealthPaymentPacket | null;
  saved: boolean;
}
export function downloadStealthJSON(value: unknown, name: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function StealthRecipient({
  disabled,
  onChange,
  initialRecipient = "",
  scopeId = DEFAULT_STEALTH_SCOPE,
}: {
  disabled: boolean;
  onChange: (choice: StealthRecipientChoice | null) => void;
  initialRecipient?: string;
  scopeId?: StealthScopeId;
}) {
  const scope = stealthScope(scopeId);
  const [enabled, setEnabled] = useState(false),
    [input, setInput] = useState("");
  const [packet, setPacket] = useState<StealthPaymentPacket | null>(null),
    [exported, setExported] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let recipient = initialRecipient;
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    if (!recipient && fragment.has("stealth")) {
      history.replaceState(
        history.state,
        "",
        window.location.pathname + window.location.search
      );
      if (
        fragment.getAll("stealth").length !== 1 ||
        [...fragment.keys()].some(key => key !== "stealth") ||
        fragment.toString().length > 4096
      ) {
        setEnabled(true);
        onChange({ packet: null, saved: false });
        toast.error("Invalid or ambiguous stealth withdrawal link");
        return;
      }
      recipient = fragment.get("stealth")!;
    }
    if (recipient) {
      setInput(recipient);
      setEnabled(true);
      setPacket(null);
      setExported(false);
      setSaved(false);
      onChange({ packet: null, saved: false });
    }
  }, [initialRecipient, onChange]);
  return (
    <section
      className="rounded-xl border border-border p-4 text-sm"
      aria-label="Stealth withdrawal destination"
    >
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={enabled}
          disabled={disabled}
          className="mt-1"
          onChange={event => {
            setEnabled(event.target.checked);
            setPacket(null);
            setExported(false);
            setSaved(false);
            onChange(
              event.target.checked ? { packet: null, saved: false } : null
            );
          }}
        />
        <span>
          <strong>Send to a Hylsia Stealth receive link</strong>
          <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
            Creates a fresh recipient address locally. Amount, time and gas
            payer remain public.
          </span>
        </span>
      </label>
      {enabled && (
        <div className="mt-4 space-y-4">
          <label className="block space-y-2">
            <span>Recipient's receive link or meta-address</span>
            <textarea
              className="min-h-24 w-full rounded-lg border border-border bg-background p-3 font-mono text-xs"
              value={input}
              disabled={disabled}
              autoComplete="off"
              spellCheck={false}
              onChange={event => {
                setInput(event.target.value);
                setPacket(null);
                setExported(false);
                setSaved(false);
                onChange({ packet: null, saved: false });
              }}
            />
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={disabled || !input.trim()}
            onClick={() => {
              try {
                const next = stealthPaymentPacket(
                  generateStealthDestination(
                    stealthMetaAddressFromInput(input, scopeId)
                  ),
                  undefined,
                  scopeId
                );
                setPacket(next);
                setExported(false);
                setSaved(false);
                onChange({ packet: next, saved: false });
              } catch (error) {
                toast.error((error as Error).message);
              }
            }}
          >
            Prepare a fresh stealth address
          </Button>
          {packet && (
            <>
              <p className="break-all font-mono text-xs">
                Recipient: {packet.address}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Save the payment recovery file before sending. The receiver can
                import it to find this address if its public announcement is
                missing. It contains no spending key. Their separate stealth
                backup is also required. Received {scope.symbol} needs ETH on{" "}
                {scope.label} at the stealth address for later transfer gas.
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                onClick={() => {
                  downloadStealthJSON(
                    packet,
                    "hylsia-stealth-payment-recovery.json"
                  );
                  setExported(true);
                }}
              >
                Download payment recovery file
              </Button>
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={saved}
                  disabled={disabled || !exported}
                  className="mt-1"
                  onChange={event => {
                    setSaved(event.target.checked);
                    onChange({ packet, saved: event.target.checked });
                  }}
                />
                <span>
                  I saved the recovery file and can share it with the receiver
                  if needed.
                </span>
              </label>
            </>
          )}
        </div>
      )}
    </section>
  );
}
