function grabPart(zone, title) {
  const pos = zone.indexOf(title);
  if (pos === -1) return null;
  const isLeg = title.includes('нога');
  const sub = isLeg ? zone.slice(Math.max(0, pos - 85), pos + 15) : zone.slice(pos, pos + 75);
  const rx = /(\d+(?:[.,]\d+)?)\s*кг.{0,35}?\(?(\d+(?:[.,]\d+)?)\s*%|\(?(\d+(?:[.,]\d+)?)\s*%\)?.{0,35}?(\d+(?:[.,]\d+)?)\s*кг/gi;
  const all = Array.from(sub.matchAll(rx));
  const hit = isLeg ? all.at(-1) : all.at(0);
  return hit ? { kg: parseFloat((hit.at(1) || hit.at(4)).replace(',', '.')), pct: parseFloat((hit.at(2) || hit.at(3)).replace(',', '.')) } : null;
}
function extractAllSegments(rawText) {
  const clean = rawText.replace(/Содержание\s+(?:мышц|Жира)\s+\d+(?:[.,]\d+)?\s*кг/g, ' ');
  const mPos = clean.indexOf('Содержание мышц');
  const fPos = clean.indexOf('Содержание Жира');
  const mZone = mPos !== -1 ? clean.slice(mPos, fPos > mPos ? fPos : clean.length) : '';
  const fZone = fPos !== -1 ? clean.slice(fPos) : '';
  const build = (z, title, fat) => {
    const item = grabPart(z, title);
    return item ? { kg: item.kg, pct: item.pct, status: getStatusLabel(item.pct, fat) } : null;
  };
  const segObj = {
    mLA: build(mZone, 'Левая рука', false), mRA: build(mZone, 'Правая рука', false),
    mTrunk: build(mZone, 'Торс', false), mLegsL: build(mZone, 'Левая нога', false), mRL: build(mZone, 'Правая нога', false),
    fLA: build(fZone, 'Левая рука', true), fRA: build(fZone, 'Правая рука', true),
    fTrunk: build(fZone, 'Торс', true), fLL: build(fZone, 'Левая нога', true), fRL: build(fZone, 'Правая нога', true)
  };
  return Object.values(segObj).filter(Boolean).length === 10 ? segObj : null;
}
const segResult = extractAllSegments(text) || parseSegments(text);
