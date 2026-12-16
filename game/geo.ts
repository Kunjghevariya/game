import type { ArchitectureMap } from "./architecture";
export type Point = [number, number];
export type Road = [number, number, number, number, number, number, number, number, number];
// x1, z1, x2, z2, full width, deck y1, deck y2, class, direction flag
export type Building = [number, number, Point[][], number];
// height, appearance seed, rings, height source (0 estimate, 1 map, 2 Overture, 3 GloBFP)
export type Landmark = { id: string; name: string; category: string; point: Point };
export type Chunk = { r: Road[]; b: Building[]; w: Point[][][]; p: Point[][][]; architecture?:ArchitectureMap };
export type City = {
  origin: Point; scale: Point; chunkSize: number; bounds: [number, number, number, number];
  bbox: [number, number, number, number]; chunks: string[]; spawn: [number, number, number];
  landmarks: Landmark[]; stats: { buildings: number; roads: number; elevated: number; mappedHeights: number; overtureHeights: number; gloBfpHeights: number }; revision: string;
};

export const dataRoot = (process.env.NEXT_PUBLIC_CITY_DATA_URL || "/data").replace(/\/$/, "");

export function toLonLat(point: Point, city: Pick<City, "origin" | "scale">): Point {
  return [city.origin[0] + point[0] / city.scale[0], city.origin[1] - point[1] / city.scale[1]];
}

export function toWorld(point: Point, city: Pick<City, "origin" | "scale">): Point {
  return [(point[0] - city.origin[0]) * city.scale[0], (city.origin[1] - point[1]) * city.scale[1]];
}

export function chunkAt(x: number, z: number, size: number) {
  return `${Math.floor(x / size)}_${Math.floor(z / size)}`;
}

export function insideRing(x: number, z: number, ring: Point[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function insidePolygon(x: number, z: number, rings: Point[][]) {
  return Boolean(rings.length && insideRing(x, z, rings[0]) && !rings.slice(1).some(ring => insideRing(x, z, ring)));
}

export function projectOnRoad(x: number, z: number, r: Road) {
  const dx = r[2] - r[0], dz = r[3] - r[1];
  const t = Math.max(0, Math.min(1, ((x - r[0]) * dx + (z - r[1]) * dz) / (dx * dx + dz * dz || 1)));
  const px = r[0] + dx * t, pz = r[1] + dz * t;
  return { x: px, z: pz, y: r[5] + (r[6] - r[5]) * t, t, distance: Math.hypot(px - x, pz - z) };
}
