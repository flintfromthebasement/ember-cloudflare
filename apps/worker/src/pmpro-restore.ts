import type { Env } from "./env";
import { searchIndex } from "./search-index";

// PMPro: going back to a restore point before a deploy, with Durable Objects' point-in-time recovery
// (developers.cloudflare.com/durable-objects/api/storage-api/#pitr-point-in-time-recovery-api). The same
// file is in the deploy branch and in its rollback builds, so whichever code an object runs as a rollback
// deploys, it can restore. `POST /api/pmpro/restore_point` notes the time and bookmarks before a deploy;
// `POST /api/pmpro/restore` sets every room, the search index and then the workspace to restore their
// storage as it was at that time when each next starts, and restarts them.

/** Why an object restarts to restore its storage, which its caller hears as the error. */
export const RESTORING = "PMPro: restoring storage";

/** What a Durable Object that can be restored has. */
export interface Restorable {
  pmproBookmark(): Promise<string>;
  pmproRestore(at: number): Promise<void>;
}

/** Sets `storage` to restore as it was at `at`, milliseconds since the epoch, when it next starts, and restarts it. */
export async function restoreStorage(ctx: DurableObjectState, at: number): Promise<void> {
  const bookmark = await ctx.storage.getBookmarkForTime(at);
  await ctx.storage.onNextSessionRestoreBookmark(bookmark);
  ctx.abort(RESTORING);
}

/** How many times each object is asked, two seconds apart: one still on the code from before a deploy lacks the method a while. */
const ATTEMPTS = 30;

/** Asks one object to restore, answering null once it restarted to, or the last error. */
export async function restoreOne(object: () => Restorable, at: number): Promise<string | null> {
  let last = "";
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    try {
      await object().pmproRestore(at);
      last = "answered without restarting";
    } catch (error) {
      last = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      if (last.includes(RESTORING)) return null;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return last.slice(0, 200);
}

/** Restores the rooms `roomIds` and the search index as they were at `at`: how many did, and why the others didn't. */
export async function restoreObjects(env: Env, roomIds: string[], at: number): Promise<{ restored: number; failed: Array<{ id: string; error: string }> }> {
  const objects: Array<[string, () => Restorable]> = [
    ...roomIds.map((id): [string, () => Restorable] => [id, () => env.CHAT_ROOM.getByName(id) as unknown as Restorable]),
    ["search", () => searchIndex(env) as unknown as Restorable],
  ];
  const outcomes = await Promise.all(objects.map(async ([id, object]) => ({ id, error: await restoreOne(object, at) })));
  const failed = outcomes.filter((outcome): outcome is { id: string; error: string } => outcome.error !== null);
  console.log(`Restored ${objects.length - failed.length} of ${objects.length} objects to ${new Date(at).toISOString()}`);
  return { restored: objects.length - failed.length, failed };
}

/** The time a restore asks for, when it's one in the last 30 days, else null. */
export function restoreTimeOf(at: unknown): number | null {
  const time = typeof at === "string" ? Date.parse(at) : NaN;
  return Number.isFinite(time) && time <= Date.now() && time >= Date.now() - 30 * 24 * 60 * 60 * 1000 ? time : null;
}
