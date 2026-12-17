const STORAGE_KEY = 'ddx_inbody_records';
let records = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
let charts = new Array();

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

function parseDDXReport(rawText) {
  const text = rawText.replace(/\s+/g, ' ');
  const m = text.match(/Дата\s+(\d{2})\.(\d{2})\.(\d{2})/);
  if (!m) return null;

  const dateStr = `${m[1]}.${m[2]}.${m[3]}`;
  const timestamp = new Date(2000 + parseInt(m[3]), parseInt(m[2]) - 1, parseInt(m[1])).getTime();
  const grab = (rx) => { const res = text.match(rx); return res ? parseNumber(res[1]) : null; };

  return {
    date: dateStr,
    timestamp,
    weight: grab(/Вес[,\s]+кг\s+([\d.,]+)/i) || grab(/Вес\s+(?:Норма|Ниже нормы|Выше нормы)?\s*([\d.,]+)\s*кг/i),
    muscle: grab(/Мышцы[,\s]+кг\s+([\d.,]+)/i) || grab(/Мышцы\s+(?:Норма|Ниже нормы|Выше нормы)?\s*([\d.,]+)\s*кг/i),
    fatPct: grab(/Жир[,\s]+%\s+([\d.,]+)/i) || grab(/Жир\s+(?:Норма|Ниже нормы|Выше нормы)?\s*([\d.,]+)\s*%/i),
    visceral: grab(/Висцеральный жир\s+(?:Ниже нормы|Норма|Выше нормы)?\s*([\d.,]+)/i),
    water: grab(/Вода\s+([\d.,]+)\s*л/i),
    bmr: grab(/Обмен веществ\s+([\d.,]+)/i),
    score: grab(/Оценка InBody\s+(\d+)\s*\/\s*100/i)
  };
}

function calcAvg(key, dec = 1) {
  const vals = records.map(r => r[key]).filter(v => v !== null && !isNaN(v));
  if (!vals.length) return null;
  return +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(dec);
}

function formatDelta(curr, prev, unit = '', inverse = false) {
  if (curr === null || prev === null) return '<span style="color:#8e8e93">—</span>';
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
    records = new Array();
    localStorage.removeItem(STORAGE_KEY);
    document.getElementById('status').textContent = '';
    render();
  }
}
function buildSingleMetricChart(id, labels, data, avg, name, unit, color, fill) {
  const datasets = new Array({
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
  });

  if (avg !== null) {
    datasets.push({
      label: `Среднее: ${avg} ${unit}`,
      data: labels.map(() => avg),
      borderColor: '#8e8e93',
      borderWidth: 1.5,
      borderDash: new Array(5, 5),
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

function render() {
  const container = document.getElementById('content');
  charts.forEach(c => c.destroy());
  charts = new Array();

  if (!records.length) {
    container.innerHTML = '<div class="empty">Нажми кнопку выше и выбери PDF-файлы из папки в «Файлах» iPhone.<br><br>Данные хранятся только в памяти твоего устройства.</div>';
    return;
  }

  const last = records[records.length - 1];
  const prev = records.length > 1 ? records[records.length - 2] : last;
  const first = records[0];
  const avgW = calcAvg('weight'), avgM = calcAvg('muscle'), avgF = calcAvg('fatPct'), avgV = calcAvg('visceral');
  const rev = records.slice().reverse();

  container.innerHTML = `
    <div style="font-size:13px; color:#8e8e93; margin-top:12px;">
      Замеров: <b>${records.length}</b> (${first.date} – ${last.date}) • <span style="font-size:12px;">пред. / сред.</span>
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
  const labels = records.map(r => r.date.slice(0, 5));
  charts.push(buildSingleMetricChart('weightChart', labels, records.map(r => r.weight), avgW, 'Вес', 'кг', '#1c1c1e', 'rgba(28,28,30,0.06)'));
  charts.push(buildSingleMetricChart('fatChart', labels, records.map(r => r.fatPct), avgF, 'Жир', '%', '#ff5500', 'rgba(255,85,0,0.1)'));
  charts.push(buildSingleMetricChart('muscleChart', labels, records.map(r => r.muscle), avgM, 'Мышцы', 'кг', '#34c759', 'rgba(52,199,89,0.08)'));
}

render();
