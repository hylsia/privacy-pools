import { executeProverJob } from "./proverJob";
import type { ProverJob, ProverReply } from "./proverMessages";

// Use the small interface we need instead of adding conflicting DOM/WebWorker lib declarations.
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ProverJob>) => void) | null;
  postMessage(reply: ProverReply): void;
};
scope.onmessage = async event => {
  scope.onmessage = null;
  scope.postMessage(await executeProverJob(event.data));
};
