/**
 * Approve several Stellar transactions back to back (bulk send, signing queue).
 *
 * Each item is still its own transaction, so the count doesn't change. What
 * changes is the waiting: the next transaction is prepared while the person
 * approves the current one, and approved ones are recorded on Stellar in the
 * background, one at a time and in order (item i uses the i-th sequence number
 * after the account's current one).
 *
 * If anything fails, everything before it still goes through; the rest is
 * left for a fresh run, because its sequence numbers no longer line up.
 */

export type Progress = { approved: number; recorded: number; total: number; waitingOn: number | null };

export type InARowOptions<T> = {
  items: T[];
  prepare: (item: T, offset: number) => Promise<string>;
  approve: (item: T, xdr: string) => Promise<string>;
  record: (item: T, signedXdr: string) => Promise<void>;
  onProgress?: (p: Progress) => void;
};

export type InARowResult<T> = { recorded: T[]; error: unknown | null };

export async function inARow<T>(o: InARowOptions<T>): Promise<InARowResult<T>> {
  const total = o.items.length;
  const recorded: T[] = [];
  let approved = 0;
  let error: unknown | null = null;
  const report = (waitingOn: number | null) => o.onProgress?.({ approved, recorded: recorded.length, total, waitingOn });

  // Prepare ahead, in order. A failed prepare stops everything after it.
  const prepared: Promise<string>[] = [];
  let chainPrep: Promise<unknown> = Promise.resolve();
  o.items.forEach((item, i) => {
    const p = chainPrep.then(() => o.prepare(item, i));
    prepared.push(p);
    chainPrep = p.catch(() => new Promise(() => {})); // after a failure, later prepares never start
  });
  prepared.forEach((p) => p.catch(() => {})); // handled below, in order

  let chainRecord: Promise<void> = Promise.resolve();
  let recordFailed = false;

  for (let i = 0; i < total; i++) {
    if (recordFailed) break;
    report(i);
    let signed: string;
    try {
      const xdr = await prepared[i];
      signed = await o.approve(o.items[i], xdr);
    } catch (e) {
      error = e;
      break;
    }
    approved++;
    const item = o.items[i];
    chainRecord = chainRecord.then(async () => {
      if (recordFailed) return;
      try {
        await o.record(item, signed);
        recorded.push(item);
        report(null);
      } catch (e) {
        recordFailed = true;
        error ??= e;
      }
    });
  }
  report(null);
  await chainRecord;
  report(null);
  return { recorded, error };
}
