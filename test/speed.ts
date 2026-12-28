/** The machines of GitHub are slow, see dev/look.mjs. */
const SLOW = process.env.CI ? 4 : 1;

/**
 * How long something takes this machine, in ms. What counts is how long the thread itself was at work: other tests run at its side, and people work on
 * the machine as well. Windows knows that in steps of 16 ms only, so there it is the clock on the wall.
 */
export function timeOf(run: () => unknown): number {
  if (process.platform === 'win32') {
    const start = performance.now();
    run();
    return (performance.now() - start) / SLOW;
  }
  const before = process.threadCpuUsage();
  run();
  const { user, system } = process.threadCpuUsage(before);
  return (user + system) / 1000 / SLOW;
}
/** The quickest of a few. `run` gets their numbers, from 0. */
export const quickest = (run: (n: number) => unknown, times = 8): number => Math.min(...Array.from({ length: times }, (_, n) => timeOf(() => run(n))));
