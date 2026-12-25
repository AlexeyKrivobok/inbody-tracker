function parseNum(str) {
  if (!str) return null;
  const v = parseFloat(String(str).replace(',', '.').replace(/[^\d.-]/g, ''));
  return isNaN(v) ? null : v;
}

function getStatusLabel(pct, isFat) {
  if (pct == null) return '';
  if (isFat) return pct < 85 ? 'Ниже нормы' : (pct > 115 ? 'Выше нормы' : 'Норма');
  return pct < 90 ? 'Ниже нормы' : (pct > 110 ? 'Выше нормы' : 'Норма');
}

function detectGender(txt) {
  if (/Пол\s*Ж|Женский/i.test(txt)) return 'female';
  if (/Пол\s*М|Мужской/i.test(txt)) return 'male';
  return null;
}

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
function calcAvg(arr, key) {
  const vals = arr.map(r => r[key]).filter(v => v != null && !isNaN(v));
  if (!vals.length) return null;
  return +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1);
}

function parseDDXReport(raw) {
  if (!raw) return null;
  const text = raw.replace(/\s+/g, ' ').trim();
  const dMatch = text.match(/Дата\s+(\d{2})\.(\d{2})\.(\d{2,4})/i);
  if (!dMatch) return null;
  const dd = dMatch.at(1), mm = dMatch.at(2), yy = dMatch.at(3).slice(-2);
  const dateStr = dd + '.' + mm + '.' + yy;
  const timestamp = new Date(2000 + parseInt(yy, 10), parseInt(mm, 10) - 1, parseInt(dd, 10)).getTime();
  const grab = (rx) => { const m = text.match(rx); return m ? parseNum(m.at(1)) : null; };
  const weight = grab(/(?:Вес|Bec)\s+(?:Норма|Ниже нормы|Выше нормы)?\s*(\d+(?:[.,]\d+)?)\s*кг/i) || grab(/Вес,\s*кг\s+(\d+(?:[.,]\d+)?)/i);
  const muscle = grab(/Мышцы\s+(?:Норма|Ниже нормы|Выше нормы)?\s*(\d+(?:[.,]\d+)?)\s*кг/i) || grab(/Мышцы,\s*кг\s+(\d+(?:[.,]\d+)?)/i);
  const fatPct = grab(/Жир\s+(?:Норма|Ниже нормы|Выше нормы)?\s*(\d+(?:[.,]\d+)?)\s*%/i) || grab(/Жир,\s*%\s+(\d+(?:[.,]\d+)?)/i);
  if (weight == null || muscle == null || fatPct == null) return null;
  return {
    date: dateStr,
    timestamp: timestamp,
    gender: detectGender(text),
    weight: weight,
    muscle: muscle,
    fatPct: fatPct,
    visceral: grab(/Висцеральный жир\s+(?:Ниже нормы|Норма|Выше нормы)?\s*(\d+(?:[.,]\d+)?)/i),
    water: grab(/Вода\s+(\d+(?:[.,]\d+)?)\s*л/i),
    bmr: grab(/Обмен веществ\s+(\d+(?:[.,]\d+)?)\s*ккал/i),
    score: grab(/Оценка InBody\s+(\d+(?:[.,]\d+)?)\s*\/\s*100/i),
    seg: extractAllSegments(text)
  };
}
