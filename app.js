const STORAGE_KEY = 'ddx_inbody_records';
let records = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
let charts = [];
let activePeriod = 'all';

function setPeriod(p) {
  activePeriod = p;
  render();
}

function getFilteredRecords() {
  if (!records.length || activePeriod === 'all') return records;
  const lastTs = records[records.length - 1].timestamp;
  const days = activePeriod === '3m' ? 92 : 183;
  const cutoff = lastTs - days * 24 * 60 * 60 * 1000;
  const filtered = records.filter(r => r.timestamp >= cutoff);
  return filtered.length ? filtered : records;
}

document.getElementById('fileInput').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;
  const statusEl = document.getElementById('status');

  if (!window.pdfjsLib) {
    statusEl.innerHTML = '<span style="color:#ff3b30">Ошибка: pdf.min.mjs не найден.</span>';
    return;
  }

  statusEl.textContent = `Обработка файлов: ${files.length}...`;
  let added = 0;

  for (const file of files) {
    try {
      const text = await extractTextFromPDF(file);
      const parsed = parseDDXReport(text);
      if (parsed && parsed.date) {
        const idx = records.findIndex(r => r.date === parsed.date);
        if (idx >= 0) records[idx] = parsed;
        else records.push(parsed);
        added++;
      }
    } catch (err) {
      console.error('Ошибка:', file.name, err);
    }
  }

  records.sort((a, b) => a.timestamp - b.timestamp);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  e.target.value = '';
  statusEl.textContent = added ? `Загружено отчетов: ${added}` : 'Не распознан формат PDF';
  render();
});

document.getElementById('backupInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const statusEl = document.getElementById('status');

  try {
    const imported = JSON.parse(await file.text());
    if (!Array.isArray(imported)) throw new Error('Формат');

    let added = 0, updated = 0;
    for (const item of imported) {
      if (item && item.date && item.timestamp) {
        const idx = records.findIndex(r => r.date === item.date);
        if (idx >= 0) { records[idx] = item; updated++; }
        else { records.push(item); added++; }
      }
    }

    records.sort((a, b) => a.timestamp - b.timestamp);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    statusEl.textContent = `Бэкап: +${added} новых, обновлено ${updated}`;
    render();
  } catch (err) {
    statusEl.innerHTML = '<span style="color:#ff3b30">Ошибка чтения файла бэкапа.</span>';
  }
  e.target.value = '';
});

function exportBackup() {
  const statusEl = document.getElementById('status');
  if (!records.length) {
    statusEl.textContent = 'Нет данных для бэкапа';
    return;
  }

  const d = new Date();
  const name = `inbody-backup-${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getFullYear()).slice(-2)}.json`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  statusEl.textContent = `Сохранен: ${name}`;
}

async function extractTextFromPDF(file) {
  const buf = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
  const page = await pdf.getPage(1);
  const content = await page.getTextContent();
  return content.items.map(i => i.str).join(' ');
}

function parseNumber(str) {
  return str ? parseFloat(str.replace(',', '.')) : null;
}

function parsePair(str) {
  const m1 = str.match(/([\d.,]+)\s*кг[\s\S]{0,35}?\(?([\d.,]+)\s*%/i);
  if (m1) return { kg: parseNumber(m1[1]), pct: parseNumber(m1[2]) };
  const m2 = str.match(/\(?([\d.,]+)\s*%\)?[\s\S]{0,35}?([\d.,]+)\s*кг/i);
  if (m2) return { kg: parseNumber(m2[2]), pct: parseNumber(m2[1]) };
  return null;
}

function extractAllPairs(blockText) {
  const res = [];
  const rx = /(?:([\d.,]+)\s*кг\s*\(?([\d.,]+)\s*%|\(?([\d.,]+)\s*%\)?\s*([\d.,]+)\s*кг)/gi;
  let match;
  while ((match = rx.exec(blockText)) !== null) {
    if (match[1]) res.push({ kg: parseNumber(match[1]), pct: parseNumber(match[2]) });
    else res.push({ kg: parseNumber(match[4]), pct: parseNumber(match[3]) });
  }
  return res;
}

function grabSegByLabel(block, label, lookBehind) {
  const idx = block.indexOf(label);
  if (idx === -1) return null;
  const slice = lookBehind ? block.slice(Math.max(0, idx - 55), idx + label.length + 25) : block.slice(idx, idx + label.length + 55);
  return parsePair(slice);
}

function parseSegments(text) {
  const mStart = text.search(/Содержание\s+мышц/i);
  const fStart = text.search(/Содержание\s+жира/i);
  if (mStart === -1 || fStart === -1) return null;

  const mBlock = text.slice(mStart, fStart);
  const fBlock = text.slice(fStart);

  if (mBlock.includes('Левая рука')) {
    const seg = {
      mLA: grabSegByLabel(mBlock, 'Левая рука', false),
      mRA: grabSegByLabel(mBlock, 'Правая рука', false),
      mTrunk: grabSegByLabel(mBlock, 'Торс', false),
      mLegsL: grabSegByLabel(mBlock, 'Левая нога', true),
      mRL: grabSegByLabel(mBlock, 'Правая нога', true),
      fLA: grabSegByLabel(fBlock, 'Левая рука', false),
      fRA: grabSegByLabel(fBlock, 'Правая рука', false),
      fTrunk: grabSegByLabel(fBlock, 'Торс', false),
      fLL: grabSegByLabel(fBlock, 'Левая нога', true),
      fRL: grabSegByLabel(fBlock, 'Правая нога', true)
    };
    if (seg.mLA && seg.mTrunk && seg.fLA) return seg;
  }

  const mPairs = extractAllPairs(mBlock);
  const fPairs = extractAllPairs(fBlock);
  if (mPairs.length < 5 || fPairs.length < 5) return null;

  return {
    mLA: mPairs[0], mRA: mPairs[1], mTrunk: mPairs[2], mLegsL: mPairs[3], mRL: mPairs[4],
    fLA: fPairs[0], fTrunk: fPairs[1], fRA: fPairs[2], fLL: fPairs[3], fRL: fPairs[4]
  };
}

function parseDDXReport(rawText) {
  const text = rawText.replace(/\s+/g, ' ');
  const m = text.match(/Дата\s+(\d{2})\.(\d{2})\.(\d{2})/);
  if (!m) return null;

  const dateStr = `${m[1]}.${m[2]}.${m[3]}`;
  const timestamp = new Date(2000 + parseInt(m[3]), parseInt(m[2]) - 1, parseInt(m[1])).getTime();
  const grab = (rx) => { const res = text.match(rx); return res ? parseNumber(res[1]) : null; };
  const seg = parseSegments(text);

  let debugTail = '';
  if (!seg) {
    const idx = text.search(/Содержание/i);
    debugTail = idx >= 0 ? text.slice(idx, idx + 450) : text.slice(-450);
  }

  return {
    date: dateStr,
    timestamp,
    weight: grab(/Вес[,\s]+кг\s+([\d.,]+)/i) || grab(/Вес\s+(?:Норма|Ниже нормы|Выше нормы)?\s*([\d.,]+)\s*кг/i),
    muscle: grab(/Мышцы[,\s]+кг\s+([\d.,]+)/i) || grab(/Мышцы\s+(?:Норма|Ниже нормы|Выше нормы)?\s*([\d.,]+)\s*кг/i),
    fatPct: grab(/Жир[,\s]+%\s+([\d.,]+)/i) || grab(/Жир\s+(?:Норма|Ниже нормы|Выше нормы)?\s*([\d.,]+)\s*%/i),
    visceral: grab(/Висцеральный жир\s+(?:Ниже нормы|Норма|Выше нормы)?\s*([\d.,]+)/i),
    water: grab(/Вода\s+([\d.,]+)\s*л/i),
    bmr: grab(/Обмен веществ\s+([\d.,]+)/i),
    score: grab(/Оценка InBody\s+(\d+)\s*\/\s*100/i),
    seg,
    debugTail
  };
}

function calcAvg(list, key, dec = 1) {
  const vals = list.map(r => r[key]).filter(v => v !== null && !isNaN(v));
  if (!vals.length) return null;
  return +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(dec);
}

function formatDelta(curr, prev, unit = '', inverse = false) {
  if (curr === null || curr === undefined || prev === null || prev === undefined) return '<span style="color:#8e8e93">—</span>';
  const diff = +(curr - prev).toFixed(2);
  if (diff === 0) return '<span style="color:#1c1c1e">без изм.</span>';
  const color = (inverse ? diff < 0 : diff > 0) ? '#34c759' : '#ff3b30';
  return `<span style="color:${color}">${diff > 0 ? '+' : ''}${diff} ${unit}</span>`;
}

function colorCell(curr, prev, suffix = '', inverse = false, bold = false) {
  if (curr === null || curr === undefined) return '<span style="color:#8e8e93">-</span>';
  let color = '#1c1c1e';
  if (prev !== null && prev !== undefined) {
    const diff = +(curr - prev).toFixed(2);
    if (diff !== 0) color = (inverse ? diff < 0 : diff > 0) ? '#34c759' : '#ff3b30';
  }
  const txt = bold ? `<b>${curr}${suffix}</b>` : `${curr}${suffix}`;
  return `<span style="color:${color}; font-weight:${color !== '#1c1c1e' ? '600' : 'normal'}">${txt}</span>`;
}

function clearData() {
  if (confirm('Удалить все загруженные замеры?')) {
    records = [];
    localStorage.removeItem(STORAGE_KEY);
    document.getElementById('status').textContent = '';
    render();
  }
}

function buildSingleMetricChart(id, labels, data, avg, name, unit, color, fill) {
  const datasets = [{
    label: `${name} (${unit})`,
    data,
    borderColor: color,
    backgroundColor: fill,
    borderWidth: 2.5,
    pointRadius: 4,
    pointHoverRadius: 6,
    pointBackgroundColor: color,
    fill: true,
    tension: 0.25
  }];

  if (avg !== null) {
    datasets.push({
      label: `Среднее: ${avg} ${unit}`,
      data: labels.map(() => avg),
      borderColor: '#8e8e93',
      borderWidth: 1.5,
      borderDash: [5, 5],
      pointRadius: 0,
      pointHoverRadius: 0,
      fill: false
    });
  }

  return new window.Chart(document.getElementById(id), {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 14, font: { size: 12 } } },
        tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label.split(':')[0]}: ${ctx.parsed.y} ${unit}` } }
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 45, font: { size: 11 } } },
        y: { grace: '15%', grid: { color: '#f2f2f7' }, ticks: { font: { size: 11 } } }
      }
    }
  });
}

function renderSegBlock(title, items, inverse) {
  return `
    <div class="chart-box">
      <div class="card-title">${title}</div>
      <div class="seg-grid">
        ${items.map(it => `
          <div class="seg-item ${it.full ? 'full' : ''}">
            <div class="seg-name">${it.name}</div>
            <div class="seg-val">${it.curr ? it.curr.kg + ' кг' : '—'} <span style="font-size:12px; font-weight:normal; color:#8e8e93;">(${it.curr ? it.curr.pct + '%' : '-'})</span></div>
            <div class="seg-sub">${formatDelta(it.curr?.kg, it.prev?.kg, 'кг', inverse)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function render() {
  const container = document.getElementById('content');
  charts.forEach(c => c.destroy());
  charts = [];

  if (!records.length) {
    container.innerHTML = '<div class="empty">Нажми кнопку выше и выбери PDF-файлы из папки в «Файлах» iPhone.<br><br>Данные хранятся только в памяти твоего устройства.</div>';
    return;
  }

  const viewRecords = getFilteredRecords();
  const last = viewRecords[viewRecords.length - 1];
  const prev = viewRecords.length > 1 ? viewRecords[viewRecords.length - 2] : last;
  const first = viewRecords[0];
  const avgW = calcAvg(viewRecords, 'weight'), avgM = calcAvg(viewRecords, 'muscle');
  const avgF = calcAvg(viewRecords, 'fatPct'), avgV = calcAvg(viewRecords, 'visceral');
  const rev = viewRecords.slice().reverse();

  let segHTML = '';
  if (last.seg) {
    const s = last.seg;
    const p = prev.seg || {};
    segHTML = renderSegBlock('Сегментарный анализ: Мышцы (пред. замер)', [
      { name: 'Левая рука', curr: s.mLA, prev: p.mLA },
      { name: 'Правая рука', curr: s.mRA, prev: p.mRA },
      { name: 'Торс', curr: s.mTrunk, prev: p.mTrunk, full: true },
      { name: 'Левая нога', curr: s.mLegsL, prev: p.mLegsL },
      { name: 'Правая нога', curr: s.mRL, prev: p.mRL }
    ], false) + renderSegBlock('Сегментарный анализ: Жир (пред. замер)', [
      { name: 'Левая рука', curr: s.fLA, prev: p.fLA },
      { name: 'Правая рука', curr: s.fRA, prev: p.fRA },
      { name: 'Торс', curr: s.fTrunk, prev: p.fTrunk, full: true },
      { name: 'Левая нога', curr: s.fLL, prev: p.fLL },
      { name: 'Правая нога', curr: s.fRL, prev: p.fRL }
    ], true);
  } else {
    const dbg = last.debugTail ? `<div style="margin-top:8px; font-size:11px; color:#555; word-break:break-all; background:#f2f2f7; padding:8px; border-radius:8px;"><b>Текст из PDF:</b> ${last.debugTail}</div>` : '';
    segHTML = `<div class="chart-box" style="font-size:13px; color:#8e8e93;">Чтобы увидеть сегментарный анализ по рукам, ногам и торсу, загрузи PDF-файлы повторно.${dbg}</div>`;
  }

  container.innerHTML = `
    <div class="period-bar">
      <button class="period-btn ${activePeriod === '3m' ? 'active' : ''}" onclick="setPeriod('3m')">3 месяца</button>
      <button class="period-btn ${activePeriod === '6m' ? 'active' : ''}" onclick="setPeriod('6m')">Полгода</button>
      <button class="period-btn ${activePeriod === 'all' ? 'active' : ''}" onclick="setPeriod('all')">Всё время</button>
    </div>

    <div style="font-size:13px; color:#8e8e93; margin-top:12px;">
      Замеров: <b>${viewRecords.length}</b> (${first.date} – ${last.date}) • <span style="font-size:12px;">пред. / сред.</span>
    </div>
    <div class="grid">
      <div class="card"><div class="card-title">Вес</div><div class="card-val">${last.weight} кг</div><div class="delta">${formatDelta(last.weight, prev.weight, 'кг', true)} <span style="color:#8e8e93">/ ср. ${avgW ?? '—'}</span></div></div>
      <div class="card"><div class="card-title">Мышцы</div><div class="card-val">${last.muscle} кг</div><div class="delta">${formatDelta(last.muscle, prev.muscle, 'кг', false)} <span style="color:#8e8e93">/ ср. ${avgM ?? '—'}</span></div></div>
      <div class="card"><div class="card-title">Жир</div><div class="card-val">${last.fatPct} %</div><div class="delta">${formatDelta(last.fatPct, prev.fatPct, '%', true)} <span style="color:#8e8e93">/ ср. ${avgF ?? '—'}%</span></div></div>
      <div class="card"><div class="card-title">Висц. жир</div><div class="card-val">${last.visceral ?? '—'}</div><div class="delta">${formatDelta(last.visceral, prev.visceral, '', true)} <span style="color:#8e8e93">/ ср. ${avgV ?? '—'}</span></div></div>
    </div>
    <div class="chart-box"><div class="card-title">Динамика веса (кг)</div><canvas id="weightChart"></canvas></div>
    <div class="chart-box"><div class="card-title">Процент жира (%)</div><canvas id="fatChart"></canvas></div>
    <div class="chart-box"><div class="card-title">Скелетные мышцы (кг)</div><canvas id="muscleChart"></canvas></div>
    ${segHTML}
    <div class="chart-box">
      <div class="card-title">История замеров</div>
      <table>
        <thead><tr><th>Дата</th><th>Вес</th><th>Мышцы</th><th>Жир</th><th>Вода</th></tr></thead>
        <tbody>
          ${rev.map((r, i) => {
            const p = rev[i + 1] || null;
            return `<tr><td>${r.date}</td><td>${colorCell(r.weight, p?.weight, '', true, true)}</td><td>${colorCell(r.muscle, p?.muscle, '', false, false)}</td><td>${colorCell(r.fatPct, p?.fatPct, '%', true, false)}</td><td>${colorCell(r.water, p?.water, 'л', false, false)}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;

  if (!window.Chart) return;
  const labels = viewRecords.map(r => r.date.slice(0, 5));
  charts.push(buildSingleMetricChart('weightChart', labels, viewRecords.map(r => r.weight), avgW, 'Вес', 'кг', '#1c1c1e', 'rgba(28,28,30,0.06)'));
  charts.push(buildSingleMetricChart('fatChart', labels, viewRecords.map(r => r.fatPct), avgF, 'Жир', '%', '#ff5500', 'rgba(255,85,0,0.1)'));
  charts.push(buildSingleMetricChart('muscleChart', labels, viewRecords.map(r => r.muscle), avgM, 'Мышцы', 'кг', '#34c759', 'rgba(52,199,89,0.08)'));
}

render();
