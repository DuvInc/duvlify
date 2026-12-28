import type { Env } from './corpus';

/**
 * The answer of `work`, or a rejection once `ms` have passed without one.
 *
 * `work` itself keeps running: nothing here can cancel a call to a binding. It
 * is only no longer waited for, and a failure that arrives late is ignored.
 */
export async function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer after ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * How long a tool waits for one file of the build.
 *
 * A file already in this city answers in a few milliseconds, one that is not in
 * a few hundred. Past this point the read is stuck, and an error the agent can
 * act on is better than a request held open until the client gives up.
 */
export const ASSET_DEADLINE_MS = 5000;

/** One file of the build, body included: a read can stall after its headers. */
export function readAsset<T>(
  env: Env,
  origin: string,
  path: string,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  return withDeadline(env.ASSETS.fetch(new URL(path, origin)).then(read), ASSET_DEADLINE_MS);
}
