/**
 * Exchanges the server holds only as "pending" placeholders until this browser seals them.
 * The plaintext lives in memory only: it is never written to disk and is lost on reload.
 */
export interface PendingSeal {
  userId: string;
  conversationId: string;
  requestId: string;
  userText: string;
  assistantText: string;
}

/** "saved", "retry" to keep it for a later attempt, or "gone" when the server can never accept it. */
export type SealOutcome = "saved" | "retry" | "gone";
export type SealSender = (entry: PendingSeal) => Promise<SealOutcome>;

const MAX_HELD = 20;

export class PendingSealQueue {
  private entries: PendingSeal[] = [];
  private running: Promise<unknown> = Promise.resolve();

  get size(): number {
    return this.entries.length;
  }

  /** Returns true when the oldest held exchange had to be dropped to make room. */
  add(entry: PendingSeal): boolean {
    const next = [...this.entries.filter((item) => item.requestId !== entry.requestId), entry];
    this.entries = next.slice(-MAX_HELD);
    return next.length > MAX_HELD;
  }

  /** The held plaintext for a stored placeholder, so reloading history does not hide it. */
  textFor(userId: string, requestId: string, role: "user" | "assistant"): string | null {
    const entry = this.entries.find((item) => item.userId === userId && item.requestId === requestId);
    return entry ? (role === "user" ? entry.userText : entry.assistantText) : null;
  }

  clear(): void {
    this.entries = [];
  }

  /** Send everything held for this user. Another account's plaintext is discarded, never sent. */
  flush(userId: string, send: SealSender): Promise<{ saved: number; held: number; gone: number }> {
    const run = this.running.then(async () => {
      this.entries = this.entries.filter((item) => item.userId === userId);
      let saved = 0;
      let gone = 0;
      for (const entry of [...this.entries]) {
        let outcome: SealOutcome;
        try {
          outcome = await send(entry);
        } catch {
          outcome = "retry";
        }
        if (outcome === "retry") continue;
        if (outcome === "saved") saved += 1;
        else gone += 1;
        this.entries = this.entries.filter((item) => item !== entry);
      }
      return { saved, held: this.entries.length, gone };
    });
    this.running = run.catch(() => undefined);
    return run;
  }
}
