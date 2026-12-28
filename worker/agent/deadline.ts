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
