export type Limiter = <T>(task: () => Promise<T>) => Promise<T>;

/** Runs at most `size` tasks at once; the rest wait their turn. */
export function createLimiter(size: number): Limiter {
  let free = size;
  const waiting: (() => void)[] = [];

  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (free > 0) free--;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await task();
    } finally {
      // Hand the slot straight to the next waiter so a newcomer cannot jump the queue.
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}
