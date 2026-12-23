export interface Box {
  x: number;
  y: number;
}

/**
 * Nudge equal-sized labels apart until none overlap, moving each as little as
 * needed. Labels keep their input order and stay inside the plot.
 */
export function spread(boxes: readonly Box[], width: number, height: number, room: {width: number; height: number}): Box[] {
  const placed = boxes.map((box) => ({...box}));
  const clamp = (value: number, size: number, limit: number) => Math.min(Math.max(value, size / 2), limit - size / 2);
  for (let round = 0; round < 200; round++) {
    let moved = false;
    placed.forEach((a, index) => {
      for (const b of placed.slice(index + 1)) {
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const [overX, overY] = [width - Math.abs(dx), height - Math.abs(dy)];
        if (overX <= 0.01 || overY <= 0.01) continue;
        moved = true;
        // Separate along whichever axis needs the shorter move.
        if (overX < overY) {
          const push = (overX / 2) * (dx < 0 ? -1 : 1);
          a.x -= push;
          b.x += push;
        } else {
          const push = (overY / 2) * (dy < 0 ? -1 : 1);
          a.y -= push;
          b.y += push;
        }
      }
    });
    for (const box of placed) {
      box.x = clamp(box.x, width, room.width);
      box.y = clamp(box.y, height, room.height);
    }
    if (!moved) break;
  }
  return placed;
}
