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

function grabPart(z, lbl) {
  const rxL = new RegExp(lbl.replace(' ', '\\s+'), 'i');
  const mL = z.match(rxL);
  if (!mL) return null;
  const i = mL.index;
  const sub = lbl.includes('нога') ? z.slice(Math.max(0, i - 110), i + 30) : z.slice(i, i + 90);
  const m = Array.from(sub.matchAll(/(\d+(?:[.,]\d+)?)\s*кг.{0,40}?\(?(\d+(?:[.,]\d+)?)\s*%|\(?(\d+(?:[.,]\d+)?)\s*%\)?.{0,40}?(\d+(?:[.,]\d+)?)\s*кг/gi));
  const hit = lbl.includes('нога') ? m.at(-1) : m.at(0);
  return hit ? { kg: parseFloat((hit.at(1) || hit.at(4)).replace(',', '.')), pct: parseFloat((hit.at(2) || hit.at(3)).replace(',', '.')) } : null;
}

function extractAllSegments(txt) {
  const c = txt.replace(/Содержание\s+(?:мышц|жира)\s+\d+(?:[.,]\d+)?\s*кг/gi, ' ');
  const mM = c.match(/Содержание\s+мышц/i), mF = c.match(/Содержание\s+жира/i);
  const mp = mM ? mM.index : -1, fp = mF ? mF.index : -1;
  const mz = mp !== -1 ? c.slice(mp, fp > mp ? fp : c.length) : '';
  const fz = fp !== -1 ? c.slice(fp) : '';
  const mk = (z, t, f) => { const v = grabPart(z, t); return v ? { kg: v.kg, pct: v.pct, status: getStatusLabel(v.pct, f) } : null; };
  const res = { mLA: mk(mz, 'Левая рука', false), mRA: mk(mz, 'Правая рука', false), mTrunk: mk(mz, 'Торс', false), mLegsL: mk(mz, 'Левая нога', false), mRL: mk(mz, 'Правая нога', false), fLA: mk(fz, 'Левая рука', true), fRA: mk(fz, 'Правая рука', true), fTrunk: mk(fz, 'Торс', true), fLL: mk(fz, 'Левая нога', true), fRL: mk(fz, 'Правая нога', true) };
  return Object.values(res).some(Boolean) ? res : null;
}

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
    seg: extractAllSegments(text),
    rawTail: text.slice(-450)
  };
}

