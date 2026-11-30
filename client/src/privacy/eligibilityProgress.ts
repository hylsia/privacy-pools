import type { NoteScreening } from "./publicData";

/** Display only. A worker heartbeat can never make a note eligible. */
export function eligibilityProgress(
  screening: NoteScreening | null,
  confirmed: boolean,
  synced: boolean
): { step: number | null; label: string } {
  if (!synced) return { step: null, label: "Checking pool history" };
  if (!confirmed) return { step: 0, label: "Waiting for confirmations" };
  switch (screening?.state.kind) {
    case "in_set":
      return { step: 3, label: "Ready to withdraw" };
    case "waiting":
      return screening.state.why === "delay"
        ? { step: 1, label: "Screening in progress" }
        : { step: 2, label: "Waiting for eligibility publication" };
    case "excluded":
      return {
        step: null,
        label: "Excluded from the current eligibility set — review My notes",
      };
    case "removal_announced":
      return {
        step: null,
        label: "Eligibility change announced — review My notes",
      };
    case "unverified":
      return { step: null, label: "Eligibility root could not be verified" };
    default:
      return { step: null, label: "Checking eligibility" };
  }
}
