const APP_VERSION = 'v3.0';
const STORAGE_KEY = 'ddx_inbody_records';
let records = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
let charts = [];
let activePeriod = 'last';
let selectedDate = null;

function setPeriod(p) {
  activePeriod = p;
  if (p !== 'last') selectedDate = null;
  render();
}

function selectRecord(dateStr) {
  selectedDate = dateStr;
  activePeriod = 'last';
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

function resetToLatest() {
  selectedDate = null;
  activePeriod = 'last';
  render();
}

function deleteRecord(dateStr, event) {
  if (event) event.stopPropagation();
  if (!confirm(`Удалить замер от ${dateStr}?`)) return;
  records = records.filter(r => r.date !== dateStr);
  if (selectedDate === dateStr) selectedDate = null;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  const statusEl = document.getElementById('status');
  if (statusEl) statusEl.textContent = `Замер от ${dateStr} удалён`;
  render();
}

function getFilteredRecords() {
  if (!records.length || activePeriod === 'all' || activePeriod === 'last') return records;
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
  selectedDate = null;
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
    selectedDate = null;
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

function parseSegments(text) {
  const rx = /(?:([\d.,]+)\s*кг(?:[^\d%]{0,45}?)([\d.,]+)\s*%|([\d.,]+)\s*%(?:[^\dк]{0,45}?)([\d.,]+)\s*кг)/gi;
  const pairs = [];
  let m;

  while ((m = rx.exec(text)) !== null) {
    const kg = m[1] ? parseNumber(m[1]) : parseNumber(m[4]);
    const pct = m[1] ? parseNumber(m[2]) : parseNumber(m[3]);
    if (kg !== null && pct !== null && kg < 45 && pct >= 30 && pct <= 250) {
      pairs.push({ kg, pct });
    }
  }

  if (pairs.length < 10) return null;

  const segPairs = pairs.slice(-10);
  return {
    mLA: segPairs[0],
    mRA: segPairs[1],
    mTrunk: segPairs[2],
    mLegsL: segPairs[3],
    mRL: segPairs[4],
    fLA: segPairs[5],
    fRA: segPairs[6],
    fTrunk: segPairs[7],
    fLL: segPairs[8],
    fRL: segPairs[9]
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
    seg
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
    selectedDate = null;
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

function findCompareRecord(targetRec, pool) {
  for (let i = 0; i < pool.length; i++) {
    if (pool[i].date !== targetRec.date && pool[i].seg) {
      return pool[i];
    }
  }
  return null;
}

function renderSegVisual(title, subtitle, zones, compareZones, inverse, accentColor) {
  const renderCard = (z, p, extraClass = '') => {
    const pct = z?.pct ?? 0;
    const barW = Math.min(100, Math.max(8, Math.round((pct / 130) * 100)));
    const statusText = pct >= 110 ? 'Выше нормы' : (pct >= 90 ? 'Норма' : 'Ниже нормы');
    return `
      <div style="background:#f9f9fb; border-radius:12px; padding:10px; ${extraClass}">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:4px; font-size:11px; color:#8e8e93; line-height:1.2;">
          <span>${z.label}</span>
          <span style="text-align:right; white-space:nowrap;">${statusText}</span>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:baseline; margin-top:5px;">
          <span style="font-size:17px; font-weight:700; color:#1c1c1e;">${z ? z.kg + ' кг' : '—'}</span>
          <span style="font-size:12px; font-weight:600;">${formatDelta(z?.kg, p?.kg, 'кг', inverse)}</span>
        </div>
        <div style="background:#e5e5ea; height:6px; border-radius:4px; margin-top:6px; overflow:hidden;">
          <div style="background:${accentColor}; width:${barW}%; height:100%; border-radius:4px;"></div>
        </div>
        <div style="font-size:11px; color:#8e8e93; margin-top:3px; text-align:right;">${z ? z.pct + '% от нормы' : ''}</div>
      </div>
    `;
  };

  return `
    <div class="chart-box">
      <div style="display:flex; justify-content:space-between; align-items:baseline; gap:8px;">
        <div class="card-title" style="margin-bottom:0;">${title}</div>
        <div style="font-size:11px; color:#8e8e93;">${subtitle}</div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px;">
        ${renderCard(zones.la, compareZones?.la)}
        ${renderCard(zones.ra, compareZones?.ra)}
        ${renderCard(zones.tr, compareZones?.tr, 'grid-column: 1 / -1;')}
        ${renderCard(zones.ll, compareZones?.ll)}
        ${renderCard(zones.rl, compareZones?.rl)}
      </div>
    </div>
  `;
}

function showVersionBadge() {
  let badge = document.getElementById('topVerBadge');
  if (!badge) {
    const h1Span = document.querySelector('h1 span');
    if (h1Span) {
      badge = document.createElement('span');
      badge.id = 'topVerBadge';
      badge.style.cssText = 'font-size:12px; font-weight:600; color:#8e8e93; background:#e5e5ea; padding:2px 7px; border-radius:6px; margin-left:8px; vertical-align:middle;';
      h1Span.appendChild(badge);
    }
  }
  if (badge) badge.textContent = APP_VERSION;
}

function render() {
  showVersionBadge();

  const container = document.getElementById('content');
  charts.forEach(c => c.destroy());
  charts = [];

  if (!records.length) {
    container.innerHTML = `<div class="empty">Нажми кнопку выше и выбери PDF-файлы из папки в «Файлах» iPhone.<br><br>Данные хранятся только в памяти твоего устройства.<div style="margin-top:24px; font-size:11px; color:#aeaeb2;">Версия приложения: ${APP_VERSION}</div></div>`;
    return;
  }

  const isLastMode = activePeriod === 'last';
  const viewRecords = getFilteredRecords();

  let targetIdx = records.length - 1;
  if (isLastMode && selectedDate) {
    const foundIdx = records.findIndex(r => r.date === selectedDate);
    if (foundIdx >= 0) targetIdx = foundIdx;
    else selectedDate = null;
  }

  const isHistoricalView = isLastMode && selectedDate && targetIdx < records.length - 1;
  const targetRec = records[targetIdx];
  const prevRec = targetIdx > 0 ? records[targetIdx - 1] : null;
  const firstInPeriod = viewRecords[0];

  const avgW = calcAvg(viewRecords, 'weight');
  const avgM = calcAvg(viewRecords, 'muscle');
  const avgF = calcAvg(viewRecords, 'fatPct');
  const avgV = calcAvg(viewRecords, 'visceral');

  const allRev = records.slice().reverse();

  let segHTML = '';
  if (targetRec.seg) {
    const s = targetRec.seg;
    let compareRec = null;
    if (isLastMode) {
      compareRec = prevRec && prevRec.seg ? prevRec : findCompareRecord(targetRec, records.slice(0, targetIdx).reverse());
    } else {
      compareRec = findCompareRecord(targetRec, viewRecords);
    }
    const b = compareRec?.seg || {};
    const subLabel = compareRec ? `изм. с ${compareRec.date}` : `${targetRec.date}`;

    segHTML = renderSegVisual(
      'Сегменты: Мышцы',
      subLabel,
      {
        la: { label: 'Левая рука', ...s.mLA },
        ra: { label: 'Правая рука', ...s.mRA },
        tr: { label: 'Торс', ...s.mTrunk },
        ll: { label: 'Левая нога', ...s.mLegsL },
        rl: { label: 'Правая нога', ...s.mRL }
      },
      { la: b.mLA, ra: b.mRA, tr: b.mTrunk, ll: b.mLegsL, rl: b.mRL },
      false,
      '#34c759'
    ) + renderSegVisual(
      'Сегменты: Жир',
      subLabel,
      {
        la: { label: 'Левая рука', ...s.fLA },
        ra: { label: 'Правая рука', ...s.fRA },
        tr: { label: 'Торс', ...s.fTrunk },
        ll: { label: 'Левая нога', ...s.fLL },
        rl: { label: 'Правая нога', ...s.fRL }
      },
      { la: b.fLA, ra: b.fRA, tr: b.fTrunk, ll: b.fLL, rl: b.fRL },
      true,
      '#ff5500'
    );
  } else {
    segHTML = '<div class="chart-box" style="font-size:13px; color:#8e8e93;">Для этого замера данные сегментов отсутствуют.</div>';
  }

  let infoLine = '';
  if (isLastMode) {
    const diffPart = prevRec ? ` • <span style="font-size:12px;">изм. с ${prevRec.date}</span>` : ' • <span style="font-size:12px;">первый замер</span>';
    const backBtn = isHistoricalView
      ? `<button onclick="resetToLatest()" style="background:#ff5500; color:#fff; border:none; border-radius:8px; padding:4px 10px; font-size:12px; font-weight:600; cursor:pointer;">К последнему</button>`
      : '';
    infoLine = `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:13px; color:#8e8e93; margin-top:12px;">
      <span>Замер от <b style="color:#1c1c1e;">${targetRec.date}</b>${diffPart}</span>
      ${backBtn}
    </div>`;
  } else {
    infoLine = `<div style="font-size:13px; color:#8e8e93; margin-top:12px;">
      Замеров: <b>${viewRecords.length}</b> (${firstInPeriod.date} – ${targetRec.date}) • <span style="font-size:12px;">пред. / сред. за период</span>
    </div>`;
  }

  const cardSub = (currVal, prevVal, avgVal, unit, inv) => {
    const dHtml = formatDelta(currVal, prevVal, unit, inv);
    if (isLastMode) return dHtml;
    return `${dHtml} <span style="color:#8e8e93">/ ср. ${avgVal ?? '—'}${unit === '%' ? '%' : ''}</span>`;
  };

  const chartsSection = isLastMode ? '' : `
    <div class="chart-box"><div class="card-title">Динамика веса (кг)</div><canvas id="weightChart"></canvas></div>
    <div class="chart-box"><div class="card-title">Процент жира (%)</div><canvas id="fatChart"></canvas></div>
    <div class="chart-box"><div class="card-title">Скелетные мышцы (кг)</div><canvas id="muscleChart"></canvas></div>
  `;

  const lastTabLabel = isHistoricalView ? `${targetRec.date.slice(0, 5)}` : 'Последний';

  container.innerHTML = `
    <div class="period-bar" style="grid-template-columns: repeat(4, 1fr);">
      <button class="period-btn ${activePeriod === 'last' ? 'active' : ''}" onclick="setPeriod('last')" style="padding:7px 2px; font-size:12px;">${lastTabLabel}</button>
      <button class="period-btn ${activePeriod === '3m' ? 'active' : ''}" onclick="setPeriod('3m')" style="padding:7px 2px; font-size:12px;">3 мес</button>
      <button class="period-btn ${activePeriod === '6m' ? 'active' : ''}" onclick="setPeriod('6m')" style="padding:7px 2px; font-size:12px;">6 мес</button>
      <button class="period-btn ${activePeriod === 'all' ? 'active' : ''}" onclick="setPeriod('all')" style="padding:7px 2px; font-size:12px;">Всё время</button>
    </div>

    ${infoLine}
    <div class="grid">
      <div class="card"><div class="card-title">Вес</div><div class="card-val">${targetRec.weight} кг</div><div class="delta">${cardSub(targetRec.weight, prevRec?.weight, avgW, 'кг', true)}</div></div>
      <div class="card"><div class="card-title">Мышцы</div><div class="card-val">${targetRec.muscle} кг</div><div class="delta">${cardSub(targetRec.muscle, prevRec?.muscle, avgM, 'кг', false)}</div></div>
      <div class="card"><div class="card-title">Жир</div><div class="card-val">${targetRec.fatPct} %</div><div class="delta">${cardSub(targetRec.fatPct, prevRec?.fatPct, avgF, '%', true)}</div></div>
      <div class="card"><div class="card-title">Висц. жир</div><div class="card-val">${targetRec.visceral ?? '—'}</div><div class="delta">${cardSub(targetRec.visceral, prevRec?.visceral, avgV, '', true)}</div></div>
    </div>
    ${chartsSection}
    ${segHTML}
    <div class="chart-box">
      <div style="display:flex; justify-content:space-between; align-items:baseline;">
        <div class="card-title">История замеров</div>
        <div style="font-size:11px; color:#8e8e93;">нажми для просмотра</div>
      </div>
      <table>
        <thead><tr><th>Дата</th><th>Вес</th><th>Мышцы</th><th>Жир</th><th>Вода</th><th style="width:24px;"></th></tr></thead>
        <tbody>
          ${allRev.map((r, i) => {
            const p = allRev[i + 1] || null;
            const isSelected = isLastMode && r.date === targetRec.date;
            const rowBg = isSelected ? 'background:#fff5f0;' : '';
            const dateBadge = isSelected ? `<b style="color:#ff5500;">${r.date}</b>` : r.date;
            return `<tr onclick="selectRecord('${r.date}')" style="cursor:pointer; ${rowBg}">
              <td style="padding:9px 4px;">${dateBadge}</td>
              <td style="padding:9px 4px;">${colorCell(r.weight, p?.weight, '', true, true)}</td>
              <td style="padding:9px 4px;">${colorCell(r.muscle, p?.muscle, '', false, false)}</td>
              <td style="padding:9px 4px;">${colorCell(r.fatPct, p?.fatPct, '%', true, false)}</td>
              <td style="padding:9px 4px;">${colorCell(r.water, p?.water, 'л', false, false)}</td>
              <td style="padding:9px 2px; text-align:right;">
                <button onclick="deleteRecord('${r.date}', event)" title="Удалить" style="background:none; border:none; color:#c7c7cc; font-size:16px; line-height:1; padding:4px 6px; cursor:pointer;">✕</button>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <div style="text-align:center; font-size:11px; color:#aeaeb2; margin-top:16px;">InBody DDX Трекер • ${APP_VERSION}</div>
  `;

  if (!isLastMode && window.Chart) {
    const labels = viewRecords.map(r => r.date.slice(0, 5));
    charts.push(buildSingleMetricChart('weightChart', labels, viewRecords.map(r => r.weight), avgW, 'Вес', 'кг', '#1c1c1e', 'rgba(28,28,30,0.06)'));
    charts.push(buildSingleMetricChart('fatChart', labels, viewRecords.map(r => r.fatPct), avgF, 'Жир', '%', '#ff5500', 'rgba(255,85,0,0.1)'));
    charts.push(buildSingleMetricChart('muscleChart', labels, viewRecords.map(r => r.muscle), avgM, 'Мышцы', 'кг', '#34c759', 'rgba(52,199,89,0.08)'));
  }
}

render();
