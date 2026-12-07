/** 求满足 a·cosh(d/(2a)) = radius 的最小颈缩半径 a（catenoid 颈部） */
export function neckRadius(distance:number, radius:number):number {
  let previous = radius / 2.4;
  for (let i = 1; i <= 100; i++) {
    const a = radius / 2.4 + (radius - radius / 2.4) * i / 100;
    const f = a * Math.cosh(distance / (2 * a));
    if (f <= radius) { previous = a; break; }
  }
  let lo = previous, hi = radius;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    if (mid * Math.cosh(distance / (2 * mid)) > radius) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}
