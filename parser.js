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

function extractAllSegments(txt) {
  const pos = txt.search(/Содержание\s+мышц/i);
  if (pos === -1) return null;
  const tail = txt.slice(pos).replace(/Содержание\s+(?:мышц|жира)\s+\d+(?:[.,]\d+)?\s*кг/gi, ' ');
  const rx = /(\d+(?:[.,]\d+)?)\s*кг\s*(?:[А-Яа-яЁё]+\s+){0,3}\(?(\d+(?:[.,]\d+)?)\s*%|\(?(\d+(?:[.,]\d+)?)\s*%\)?\s*(?:[А-Яа-яЁё]+\s+){0,3}(\d+(?:[.,]\d+)?)\s*кг/gi;
  const pairs = Array.from(tail.matchAll(rx)).map(m => {
    const kg = parseFloat((m.at(1) || m.at(4)).replace(',', '.'));
    const pct = parseFloat((m.at(2) || m.at(3)).replace(',', '.'));
    return { kg, pct };
  }).filter(p => p.kg < 45 && p.pct > 15 && p.pct < 260);
  if (pairs.length < 10) return null;
  const mk = (i, fat) => ({ kg: pairs.at(i).kg, pct: pairs.at(i).pct, status: getStatusLabel(pairs.at(i).pct, fat) });
  return {
    mLA: mk(0, false), mRA: mk(1, false), mTrunk: mk(2, false), mLegsL: mk(3, false), mRL: mk(4, false),
    fLA: mk(5, true), fRA: mk(6, true), fTrunk: mk(7, true), fLL: mk(8, true), fRL: mk(9, true)
  };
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

