/** Runs jobs one after the other, in the order they came. One that fails does not stop the next. */
export type Queue = <T>(job: () => Promise<T>) => Promise<T>;

export function createQueue(): Queue {
  let last: Promise<unknown> = Promise.resolve();
  return (job) => {
    const mine = last.then(job);
    last = mine.catch(() => undefined); // Whoever gave the job hears of it through `mine`.
    return mine;
  };
}
