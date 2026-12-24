/**
 * How long something takes this machine, in ms. What counts is how long the thread itself was at work: other tests run at its side, and people work on
 * the machine as well.
 */
export function timeOf(run: () => unknown): number {
  const before = process.threadCpuUsage();
  run();
  const { user, system } = process.threadCpuUsage(before);
  return (user + system) / 1000;
}
/** The quickest of a few. `run` gets their numbers, from 0. */
export const quickest = (run: (n: number) => unknown, times = 8): number => Math.min(...Array.from({ length: times }, (_, n) => timeOf(() => run(n))));
