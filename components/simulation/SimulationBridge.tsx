"use client";
/**
 * Keeps the collection store's sync target in step with the simulated demo
 * account, and replays queued collection ops to a browser-only sink (the
 * simulated cloud). Disabled outside demo mode: then it only makes sure a
 * stale simulated target from an earlier demo session is cleared.
 */
import { useEffect } from "react";
import { useCollection } from "@/stores/collection";
import { useSimulation } from "@/stores/simulation";
import { getDB } from "@/lib/offline/db";
import { flushOutbox } from "@/lib/offline/sync";

export function SimulationBridge({ enabled, account }: { enabled: boolean; account: boolean }) {
  const signedIn = useSimulation((s) => !!s.account);
  const recordSync = useSimulation((s) => s.recordSync);
  const setSyncTarget = useCollection((s) => s.setSyncTarget);
  const syncTarget = useCollection((s) => s.syncTarget);
  const pending = useCollection((s) => s.pendingWrites);

  useEffect(() => {
    // `persist` is absent when the browser blocks storage; the simulation then lives in memory only.
    if (enabled) void useSimulation.persist?.rehydrate();
  }, [enabled]);

  useEffect(() => {
    if (account && signedIn) setSyncTarget("simulated");
    else if (useCollection.getState().syncTarget === "simulated") setSyncTarget("device");
  }, [account, signedIn, setSyncTarget]);

  useEffect(() => {
    if (syncTarget !== "simulated" || pending > 0) return;
    let cancelled = false;
    void (async () => {
      const ops: Array<{ opKey: string; kind: string; at: string }> = [];
      try {
        await flushOutbox(getDB(), {
          async apply(op) {
            if (cancelled) throw new Error("cancelled");
            ops.push({ opKey: op.opKey, kind: op.kind, at: new Date().toISOString() });
          },
        });
      } catch {
        /* IndexedDB unavailable: nothing to replay */
      }
      if (ops.length) recordSync(ops);
    })();
    return () => {
      cancelled = true;
    };
  }, [syncTarget, pending, recordSync]);

  return null;
}
