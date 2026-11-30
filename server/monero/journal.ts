import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { MoneroReview } from "../../shared/monero";
import { MoneroError } from "./rpc";

const atomic = z
  .string()
  .regex(/^(0|[1-9]\d{0,19})$/)
  .refine(value => BigInt(value) < 2n ** 64n);
const address = z
  .string()
  .regex(/^(?:[1-9A-HJ-NP-Za-km-z]{95}|[1-9A-HJ-NP-Za-km-z]{106})$/);
export const recordSchema = z
  .object({
    id: z.string().regex(/^[a-f0-9]{64}$/),
    network: z.enum(["mainnet", "stagenet", "testnet"]),
    walletAddress: address,
    address,
    amount: atomic,
    fee: atomic,
    txHash: z.string().regex(/^[a-f0-9]{64}$/),
    createdAt: z.number().int().nonnegative(),
    expiresAt: z.number().int().nonnegative(),
    status: z.enum(["review", "unknown", "submitted", "confirmed"]),
    metadata: z
      .string()
      .min(2)
      .max(1_048_576)
      .regex(/^(?:[a-f0-9]{2})+$/),
  })
  .strict();
export type MoneroRecord = z.infer<typeof recordSchema>;
export interface MoneroJournal {
  read(): MoneroRecord | null;
  write(record: MoneroRecord | null): void;
}
export function publicReview(record: MoneroRecord | null): MoneroReview | null {
  if (!record) return null;
  const { metadata: _metadata, ...review } = record;
  return review;
}
function privateFile(file: string) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0)
    throw new MoneroError(
      "Monero runtime files must be private regular files (0600)"
    );
}
/** Signed metadata never enters an API response or browser storage. fsync precedes every relay attempt. */
export class FileMoneroJournal implements MoneroJournal {
  private file: string;
  constructor(private directory: string) {
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    const stat = fs.lstatSync(directory);
    if (
      !stat.isDirectory() ||
      stat.isSymbolicLink() ||
      (stat.mode & 0o077) !== 0
    )
      throw new MoneroError("Use a private Monero runtime directory (0700)");
    this.file = path.join(directory, "outbox.json");
  }
  read(): MoneroRecord | null {
    if (!fs.existsSync(this.file)) return null;
    privateFile(this.file);
    const fd = fs.openSync(
      this.file,
      fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW
    );
    try {
      if (fs.fstatSync(fd).size > 1_100_000) throw new Error();
      return recordSchema
        .nullable()
        .parse(JSON.parse(fs.readFileSync(fd, "utf8")));
    } catch {
      throw new MoneroError(
        "Monero outbox cannot be read. Retain it and recover the saved transaction before sending",
        503
      );
    } finally {
      fs.closeSync(fd);
    }
  }
  write(record: MoneroRecord | null) {
    if (record) recordSchema.parse(record);
    const temporary = path.join(
      this.directory,
      `.outbox-${randomBytes(12).toString("hex")}`
    );
    try {
      const fd = fs.openSync(temporary, "wx", 0o600);
      try {
        fs.writeFileSync(fd, JSON.stringify(record));
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(temporary, this.file);
      const directory = fs.openSync(this.directory, "r");
      try {
        fs.fsyncSync(directory);
      } finally {
        fs.closeSync(directory);
      }
    } catch {
      throw new MoneroError(
        "Could not durably save the Monero outbox. No relay was authorized",
        503
      );
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
  }
  /** Prevent two local companions from racing against one journal. Dead-process locks may be reclaimed. */
  acquireLock(): () => void {
    const file = path.join(this.directory, "runtime.lock");
    if (fs.existsSync(file)) {
      privateFile(file);
      const pid = Number(fs.readFileSync(file, "utf8"));
      if (!Number.isSafeInteger(pid) || pid <= 0)
        throw new MoneroError(
          "Invalid Monero runtime lock; inspect it before restarting"
        );
      try {
        process.kill(pid, 0);
        throw new MoneroError(
          "Another Monero companion is using this runtime directory"
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
        fs.unlinkSync(file);
      }
    }
    const fd = fs.openSync(file, "wx", 0o600);
    fs.writeFileSync(fd, String(process.pid));
    fs.closeSync(fd);
    return () => {
      if (
        fs.existsSync(file) &&
        fs.readFileSync(file, "utf8") === String(process.pid)
      )
        fs.unlinkSync(file);
    };
  }
}
