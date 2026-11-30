import { useCallback, useEffect, useRef, useState } from "react";
import {
  createStealthSession,
  openStealthSession,
  persistStealthState,
  stealthStorageKey,
  type StealthSession,
  type StealthVaultState,
} from "@shared/privacy/stealthVault";
import {
  DEFAULT_STEALTH_SCOPE,
  type StealthScopeId,
} from "@shared/privacy/stealthScopes";

/** Local-only vault with independent keys, explicit restore, cross-tab locking and stale-session cancellation. */
export function useStealthVault(scope: StealthScopeId = DEFAULT_STEALTH_SCOPE) {
  const storageKey = stealthStorageKey(scope);
  const [state, setState] = useState<StealthVaultState | null>(null),
    [exists, setExists] = useState(false);
  const [lockVersion, setLockVersion] = useState(0);
  const session = useRef<StealthSession | null>(null),
    encoded = useRef<string | null>(null),
    epoch = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const mounted = useRef(false);
  const lock = useCallback(() => {
    epoch.current++;
    session.current = null;
    setState(null);
    setLockVersion(value => value + 1);
  }, [storageKey]);
  useEffect(() => {
    mounted.current = true;
    try {
      encoded.current = localStorage.getItem(storageKey);
      setExists(encoded.current !== null);
    } catch {
      /* Writes fail explicitly when requested. */
    }
    const changed = (event: StorageEvent) => {
      const current =
        event.key === null ? localStorage.getItem(storageKey) : event.newValue;
      if (
        (event.key === null || event.key === storageKey) &&
        current !== encoded.current
      ) {
        lock();
        encoded.current = current;
        setExists(current !== null);
      }
    };
    window.addEventListener("storage", changed);
    let timer: ReturnType<typeof setTimeout>;
    const idle = () => {
      clearTimeout(timer);
      timer = setTimeout(lock, 5 * 60_000);
    };
    window.addEventListener("pointerdown", idle);
    window.addEventListener("keydown", idle);
    idle();
    return () => {
      mounted.current = false;
      epoch.current++;
      session.current = null;
      clearTimeout(timer);
      window.removeEventListener("storage", changed);
      window.removeEventListener("pointerdown", idle);
      window.removeEventListener("keydown", idle);
    };
  }, [lock, storageKey]);
  const assertCurrent = useCallback(
    (expectedEpoch: number) => {
      if (
        !mounted.current ||
        epoch.current !== expectedEpoch ||
        !session.current ||
        localStorage.getItem(storageKey) !== encoded.current
      )
        throw new Error(
          "Stealth session changed or locked. Unlock it again before continuing"
        );
    },
    [storageKey]
  );
  const capture = () => {
    const id = epoch.current;
    assertCurrent(id);
    return { state: session.current!.state, assert: () => assertCurrent(id) };
  };
  const withLock = async <T>(operation: () => Promise<T>): Promise<T> => {
    if (!navigator.locks)
      throw new Error(
        "This browser needs Web Locks support to safely update the stealth vault"
      );
    return await navigator.locks.request(storageKey, operation);
  };
  const change = (
    edit: (state: StealthVaultState) => StealthVaultState,
    expectedEpoch = epoch.current
  ): Promise<void> => {
    const work = queue.current
      .catch(() => undefined)
      .then(() =>
        withLock(async () => {
          assertCurrent(expectedEpoch);
          const current = session.current!,
            next = edit(current.state);
          const raw = await persistStealthState({
            storage: localStorage,
            expected: encoded.current,
            session: current,
            state: next,
            assertCurrent: () => assertCurrent(expectedEpoch),
          });
          encoded.current = raw;
          current.state = next;
          setState(next);
        })
      );
    queue.current = work;
    return work;
  };
  const install = async (
    next: StealthSession,
    expectedRaw: string | null,
    id: number
  ) =>
    withLock(async () => {
      const active = () => {
        if (!mounted.current || epoch.current !== id)
          throw new Error("Stealth session changed");
      };
      active();
      const raw = await persistStealthState({
        storage: localStorage,
        expected: expectedRaw,
        session: next,
        state: next.state,
        assertCurrent: active,
      });
      active();
      encoded.current = raw;
      session.current = next;
      setState(next.state);
      setExists(true);
    });
  const create = async (password: string, fromBlock: bigint) => {
    if (localStorage.getItem(storageKey) !== null)
      throw new Error(
        "A stealth profile already exists. Unlock or restore its backup"
      );
    const id = ++epoch.current;
    session.current = null;
    setState(null);
    await install(
      await createStealthSession(password, fromBlock, scope),
      null,
      id
    );
  };
  const unlock = async (password: string) => {
    const raw = localStorage.getItem(storageKey);
    if (!raw) throw new Error("No stored stealth profile; restore its backup");
    const id = ++epoch.current;
    session.current = null;
    setState(null);
    const next = await openStealthSession(raw, password, scope);
    if (
      !mounted.current ||
      epoch.current !== id ||
      localStorage.getItem(storageKey) !== raw
    )
      throw new Error("Stealth vault changed while unlocking");
    encoded.current = raw;
    session.current = next;
    setState(next.state);
    setExists(true);
  };
  const restore = async (text: string, password: string) => {
    const id = ++epoch.current,
      raw = localStorage.getItem(storageKey);
    session.current = null;
    setState(null);
    const next = await openStealthSession(text, password, scope);
    if (raw)
      throw new Error(
        "A stealth profile is already stored here. Unlock it to retain its latest payment journal; verify this file as a backup instead"
      );
    next.state = {
      ...next.state,
      cursor: null,
      cursorHash: null,
      backupVerified: true,
    };
    await install(next, raw, id);
  };
  const backup = () => {
    capture();
    if (!encoded.current) throw new Error("Stealth storage is unavailable");
    return encoded.current;
  };
  const verifyBackup = async (text: string, password: string) => {
    const captured = capture(),
      restored = await openStealthSession(text, password, scope);
    captured.assert();
    if (restored.state.seed !== captured.state.seed)
      throw new Error("Backup belongs to another stealth profile");
    await change(current => ({ ...current, backupVerified: true }));
  };
  return {
    state,
    exists,
    lockVersion,
    lock,
    capture,
    change,
    create,
    unlock,
    restore,
    backup,
    verifyBackup,
  };
}
