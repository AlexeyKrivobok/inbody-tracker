function parseNumber(s) { return s ? parseFloat(s.replace(',', '.')) : null; }

function getStatusLabel(p, isFat = false) {
  if (p === null) return 'Норма';
  if (isFat) return p < 85 ? 'Ниже нормы' : p > 115 ? 'Выше нормы' : 'Норма';
  return p < 90 ? 'Ниже нормы' : p > 110 ? 'Выше нормы' : 'Норма';
}

function detectGender(t) {
  if (/Пол\s*Жен(?:ский|\.)?/i.test(t) || /Пол\s+Ж(?:\s|$)/i.test(t) || /\bЖенский\b/i.test(t)) return 'female';
  if (/Пол\s*Муж(?:ской|\.)?/i.test(t) || /Пол\s+М(?:\s|$)/i.test(t) || /\bМужской\b/i.test(t)) return 'male';
  return null;
}

function parseSegments(text) {
  const sIdx = Math.max(text.indexOf('Содержание Жира'), text.indexOf('Содержание мышц'));
  let area = sIdx !== -1 ? text.slice(sIdx) : text;
  area = area.replace(/Содержание\s+(?:мышц|Жира)\s+[\d.,]+\s*кг/gi, ' ');

  const res = new Array();
  const rx = /(?:([\d.,]+)\s*кг\s*\(?([\d.,]+)\s*%|\(?([\d.,]+)\s*%\)?\s*([\d.,]+)\s*кг)/gi;
  let m;
  while ((m = rx.exec(area)) !== null) {
    const kg = m.at(1) ? parseNumber(m.at(1)) : parseNumber(m.at(4));
    const pct = m.at(1) ? parseNumber(m.at(2)) : parseNumber(m.at(3));
    if (kg > 0.05 && kg < 45 && pct > 20 && pct < 250) res.push({ kg, pct });
  }
  if (res.length < 10) return null;
  const p = res.slice(-10);
  const mk = (idx, isFat) => ({ kg: p.at(idx).kg, pct: p.at(idx).pct, status: getStatusLabel(p.at(idx).pct, isFat) });

  return text.includes('Левая рука')
    ? { mLA: mk(0, false), mRA: mk(1, false), mTrunk: mk(2, false), mLegsL: mk(3, false), mRL: mk(4, false), fLA: mk(5, true), fRA: mk(6, true), fTrunk: mk(7, true), fLL: mk(8, true), fRL: mk(9, true) }
    : { mLA: mk(0, false), mRA: mk(1, false), mTrunk: mk(2, false), mLegsL: mk(3, false), mRL: mk(4, false), fLA: mk(5, true), fTrunk: mk(6, true), fRA: mk(7, true), fLL: mk(8, true), fRL: mk(9, true) };
}

function parseDDXReport(raw) {
  const text = raw.replace(/\s+/g, ' '), m = text.match(/Дата\s+(\d{2})\.(\d{2})\.(\d{2})/);
  if (!m) return null;
  const grab = (rx) => { const r = text.match(rx); return r ? parseNumber(r.at(1)) : null; };
  return {
    date: `${m.at(1)}.${m.at(2)}.${m.at(3)}`,
    timestamp: new Date(2000 + parseInt(m.at(3)), parseInt(m.at(2)) - 1, parseInt(m.at(1))).getTime(),
    gender: detectGender(text),
    weight: grab(/Вес[,\s]+кг\s+([\d.,]+)/i) || grab(/Вес\s+(?:Норма|Ниже нормы|Выше нормы)?\s*([\d.,]+)\s*кг/i),
    muscle: grab(/Мышцы[,\s]+кг\s+([\d.,]+)/i) || grab(/Мышцы\s+(?:Норма|Ниже нормы|Выше нормы)?\s*([\d.,]+)\s*кг/i),
    fatPct: grab(/Жир[,\s]+%\s+([\d.,]+)/i) || grab(/Жир\s+(?:Норма|Ниже нормы|Выше нормы)?\s*([\d.,]+)\s*%/i),
    visceral: grab(/Висцеральный жир\s+(?:Ниже нормы|Норма|Выше нормы)?\s*([\d.,]+)/i),
    water: grab(/Вода\s+([\d.,]+)\s*л/i), bmr: grab(/Обмен веществ\s+([\d.,]+)/i),
    score: grab(/Оценка InBody\s+(\d+)\s*\/\s*100/i), seg: parseSegments(text)
  };
}

function calcAvg(list, k) {
  const v = list.map(r => r[k]).filter(x => x !== null && !isNaN(x));
  return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : null;
}
