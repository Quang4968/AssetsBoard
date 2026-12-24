/** How far pixels are from a part of a picture. Exact, so a line around a part is as wide everywhere and has no gap. */

/** For every pixel the distance to the nearest one that is `marked`, in px from middle to middle. Without any marked pixel it is larger than the picture. */
export function distanceTo(marked: Uint8Array, width: number, height: number): Float32Array {
  const away = new Float32Array(marked.length);
  // First straight up and down only.
  for (let i = 0; i < away.length; i++) away[i] = marked[i] ? 0 : i < width ? width + height : away[i - width]! + 1;
  for (let i = away.length - width - 1; i >= 0; i--) away[i] = Math.min(away[i]!, away[i + width]! + 1);
  const row = new Float64Array(width);
  // Every pixel of a row spreads its distance sideways, squared it is a parabola. `lowest`: whose parabola lies lowest, `from`: from which place on.
  const lowest = new Int32Array(width);
  const from = new Float64Array(width + 1);
  for (let start = 0; start < away.length; start += width) {
    for (let x = 0; x < width; x++) row[x] = away[start + x]! ** 2;
    let last = 0;
    from[0] = -Infinity;
    lowest[0] = 0;
    for (let x = 1; x < width; x++) {
      const meets = () => (row[x]! + x * x - row[lowest[last]!]! - lowest[last]! ** 2) / (2 * (x - lowest[last]!));
      let place = meets();
      while (place <= from[last]!) { last--; place = meets(); }
      last++;
      lowest[last] = x;
      from[last] = place;
    }
    from[last + 1] = Infinity;
    for (let x = 0, n = 0; x < width; x++) {
      while (from[n + 1]! < x) n++;
      away[start + x] = Math.sqrt((x - lowest[n]!) ** 2 + row[lowest[n]!]!);
    }
  }
  return away;
}
