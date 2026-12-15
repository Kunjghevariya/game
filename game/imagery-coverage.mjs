export function distanceMeters([lon, lat], [otherLon, otherLat]) {
  const x = (lon - otherLon) * 111195 * Math.cos((lat + otherLat) * Math.PI / 360);
  return Math.hypot(x, (lat - otherLat) * 111195);
}

export function imageryGrid([west, south, east, north]) {
  const columns = Math.ceil((east - west) / .009);
  const rows = Math.ceil((north - south) / .009);
  if (!(columns > 0 && rows > 0) || columns * rows > 150) throw new Error("Choose a positive area of at most 150 survey cells.");
  const section = (a, b, i, count) => a + (b - a) * i / count;
  return Array.from({length:columns * rows}, (_, i) => {
    const col = i % columns, row = Math.floor(i / columns);
    return [section(west,east,col,columns),section(south,north,row,rows),section(west,east,col+1,columns),section(south,north,row+1,rows)];
  });
}

export function mapillaryImage(image) {
  const point = image.computed_geometry?.coordinates ?? image.geometry?.coordinates;
  if (!image.id || !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) return null;
  const captured = typeof image.captured_at === "number" && Number.isFinite(image.captured_at) && image.captured_at > 0
    ? new Date(image.captured_at) : null;
  return {id:String(image.id), point, sequence:typeof image.sequence === "string" ? image.sequence : null,
    date:captured && Number.isFinite(captured.getTime()) ? captured.toISOString() : null,
    heading:Number.isFinite(image.computed_compass_angle) ? image.computed_compass_angle : null,
    panoramic:image.is_pano === true};
}

export function summarizeImagery(images, reviews = {}) {
  const dated = images.flatMap(image => image.date ? [image.date] : []).sort();
  const sequences = new Map();
  for (const image of images) {
    if (!image.sequence || !image.date) continue;
    const group = sequences.get(image.sequence) ?? [];
    group.push(image);
    sequences.set(image.sequence, group);
  }
  const continuity = [...sequences].map(([id, points]) => {
    points.sort((a,b) => a.date.localeCompare(b.date));
    let runs = 1, frames = 1, length = 0, longestFrames = 1, longestMeters = 0;
    for (let i = 1; i < points.length; i++) {
      const step = distanceMeters(points[i].point, points[i-1].point);
      const gap = (Date.parse(points[i].date) - Date.parse(points[i-1].date)) / 1000;
      if (step > 12 || gap > 8) {
        frames = 1;
        length = 0;
        runs++;
      } else {
        frames++;
        length += step;
      }
      longestFrames = Math.max(longestFrames, frames);
      longestMeters = Math.max(longestMeters, length);
    }
    return {id, frames:points.length, runs, longestFrames, longestMeters:Math.round(longestMeters)};
  });
  let reviewed = 0, visible = 0;
  for (const image of images) {
    const review = Object.hasOwn(reviews,image.id) && reviews[image.id];
    if (typeof review?.facadeVisible !== "boolean" || !review.evidence?.trim()) continue;
    reviewed++;
    visible += Number(review.facadeVisible);
  }
  return {imageCount:images.length, panoramas:images.filter(image => image.panoramic).length,
    datedImages:dated.length, earliest:dated[0] ?? null, latest:dated.at(-1) ?? null,
    sequenceCount:sequences.size, continuity:continuity.sort((a,b) => b.longestMeters - a.longestMeters),
    facadeVisibility:{reviewed, visible, unknown:images.length - reviewed}};
}
