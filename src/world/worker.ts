/** Paints the mountain off the main thread and sends it back in pieces, the ones nearest to the window first. */
import meta from '../data/dem.json';
import { rockDetail } from './detail';
import { decodeDem, type Dem, type Layout } from './geom';
import { paintRelief } from './relief';
import { paintTile } from './tile';
import { wallBeside } from './wall';
import { buildWorld, digCave } from './world';

export type ToWorker = { id: number; layout: Layout; tile: number; order: number[]; lamp: boolean; demUrl: string };

/** What the page may want to know about the finished drawing. */
export interface Drawn {
  mouth: number;                      // y where the shaft opens
  stretch: number;                    // how many times the ridge is stretched upwards
  trail: number[];                    // x,y,x,y... along the ground
  rules: { x: number; y: number; len: number; w: number; lean: number; group: number }[];   // one stalactite per rule, root at x,y
  wall: number[];                     // from the rope to the rock at its right, every WALL_STEP px from the mouth down
}
export type FromWorker = { id: number } & (
  | { type: 'drawn'; drawn: Drawn }
  | { type: 'tile'; index: number; y: number; h: number; bmp: ImageBitmap }
  | { type: 'relief'; y0: number; y1: number; bmp: ImageBitmap }
  | { type: 'detail'; data: Uint8Array }
  | { type: 'done'; ms: number }
  | { type: 'failed'; why: string });

const post = (m: FromWorker, move: Transferable[] = []) => (self as unknown as { postMessage(m: FromWorker, t: Transferable[]): void }).postMessage(m, move);
/** lets a newer order come in between two pieces */
const breathe = () => new Promise(r => setTimeout(r));
let dem: Promise<Dem> | null = null, current = 0, detailed = false;

/** The heights of the ridge. A page that says "not found" is also bytes, and would be drawn as wild peaks through the text. */
async function heightsFrom(url: string): Promise<Dem> {
  const answer = await fetch(url), bytes = new Uint8Array(await answer.arrayBuffer());
  if (!answer.ok || bytes.length !== meta.nu * meta.nv * 2) throw new Error(`no heights: status ${answer.status}, ${bytes.length} bytes`);
  return decodeDem(meta as Omit<Dem, 'h'>, bytes);
}

self.onmessage = ({ data: order }: MessageEvent<ToWorker>) => {
  // the page then keeps its plain gradient, and the next order tries again
  paint(order).catch(error => post({ type: 'failed', id: order.id, why: String(error) }));
};

async function paint({ id, layout: L, tile, order, lamp, demUrl }: ToWorker) {
  current = id;
  const started = performance.now(), stale = () => current !== id;
  dem ??= heightsFrom(demUrl).catch(error => { dem = null; throw error; });
  const heights = await dem;
  if (stale()) return;
  const w = buildWorld(L, heights);
  const send = (index: number) => {
    const y = index * tile, h = Math.min(tile, L.H - y), bmp = paintTile(w, y, h, lamp);
    post({ type: 'tile', id, index, y, h, bmp }, [bmp]);
  };

  // the first screen goes out before the cave is even dug
  const early = order[0] === 0;
  if (early) { send(0); await breathe(); if (stale()) return; }
  digCave(w);
  const trail: number[] = [];
  for (let x = 0; x <= L.W; x += 6) trail.push(x, w.surf(x));
  post({ type: 'drawn', id, drawn: { mouth: w.mouth, stretch: w.V.sy / (w.V.W / (w.V.u1 - w.V.u0)), trail, rules: w.rules.map(({ x, y, len, w, lean, group }) => ({ x, y, len, w, lean, group: group! })), wall: wallBeside(w) } });

  let relief = !lamp;
  for (const i of order) {
    await breathe();
    if (stale()) return;
    if (early && i === 0 && w.mouth - 160 > tile) continue;   // nothing of the cave is in it
    if (!relief && (i + 1) * tile > L.dark[0]) {
      relief = true;
      const y0 = Math.floor(L.dark[0]) - 60, bmp = paintRelief(w, y0, L.H);
      post({ type: 'relief', id, y0, y1: L.H, bmp }, [bmp]);
    }
    send(i);
  }
  if (lamp && !detailed) { detailed = true; const data = rockDetail(); post({ type: 'detail', id, data }, [data.buffer]); }
  post({ type: 'done', id, ms: performance.now() - started });
}
