const STORAGE_KEY = 'ddx_inbody_records';
let records = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
let charts = [];

document.getElementById('fileInput').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;

  const statusEl = document.getElementById('status');

  if (!window.pdfjsLib) {
    statusEl.innerHTML = '<span style="color:#ff3b30">Ошибка: файл pdf.min.mjs не найден в репозитории.</span>';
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
      console.error('Ошибка чтения файла:', file.name, err);
    }
  }

  records.sort((a, b) => a.timestamp - b.timestamp);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  e.target.value = '';
  statusEl.textContent = added ? `Загружено отчетов: ${added}` : 'Не удалось распознать формат PDF';
  render();
});

async function extractTextFromPDF(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const page = await pdf.getPage(1);
  const content = await page.getTextContent();
  return content.items.map(item => item.str).join(' ');
}

function parseNumber(str) {
  if (!str) return null;
  return parseFloat(str.replace(',', '.'));
}

function parseDDXReport(rawText) {
  const text = rawText.replace(/\s+/g, ' ');

  const dateMatch = text.match(/Дата\s+(\d{2})\.(\d{2})\.(\d{2})/);
  if (!dateMatch) return null;

  const [_, d, m, y] = dateMatch;
  const dateStr = `${d}.${m}.${y}`;
  const timestamp = new Date(2000 + parseInt(y), parseInt(m) - 1, parseInt(d)).getTime();

  const grab = (regex) => {
    const match = text.match(regex);
    return match ? parseNumber(match[1]) : null;
  };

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

function calcAvg(key, decimals = 1) {
  const vals = records.map(r => r[key]).filter(v => v !== null && !isNaN(v));
  if (!vals.length) return null;
  const sum = vals.reduce((acc, v) => acc + v, 0);
  return +(sum / vals.length).toFixed(decimals);
}

function formatDelta(curr, prev, unit = '', inverse = false) {
  if (curr === null || prev === null) return '<span style="color:#8e8e93">—</span>';
  const diff = +(curr - prev).toFixed(2);
  if (diff === 0) return '<span style="color:#1c1c1e">без изм.</span>';
  const sign = diff > 0 ? '+' : '';
  const isGood = inverse ? diff < 0 : diff > 0;
  const color = isGood ? '#34c759' : '#ff3b30';
  return `<span style="color:${color}">${sign}${diff} ${unit}</span>`;
}

function colorCell(curr, prev, suffix = '', inverse = false, bold = false) {
  if (curr === null || curr === undefined) return '<span style="color:#8e8e93">-</span>';
  let color = '#1c1c1e';
  if (prev !== null && prev !== undefined) {
    const diff = +(curr - prev).toFixed(2);
    if (diff !== 0) {
      const isGood = inverse ? diff < 0 : diff > 0;
      color = isGood ? '#34c759' : '#ff3b30';
    }
  }
  const content = bold ? `<b>${curr}${suffix}</b>` : `${curr}${suffix}`;
  return `<span style="color:${color}; font-weight:${color !== '#1c1c1e' ? '600' : 'normal'}">${content}</span>`;
}

function clearData() {
  if (confirm('Удалить все загруженные замеры?')) {
    records = [];
    localStorage.removeItem(STORAGE_KEY);
    render();
  }
}

function buildSingleMetricChart(canvasId, labels, dataPoints, avgValue, labelName, unit, lineColor, fillColor) {
  const avgLine = avgValue !== null ? labels.map(() => avgValue) : new Array();
  const datasets = new Array(
    {
      label: `${labelName} (${unit})`,
      data: dataPoints,
      borderColor: lineColor,
      backgroundColor: fillColor,
      borderWidth: 2.5,
      pointRadius: 4,
      pointHoverRadius: 6,
      pointBackgroundColor: lineColor,
      fill: true,
      tension: 0.25
    }
  );

  if (avgValue !== null) {
    datasets.push({
      label: `Среднее: ${avgValue} ${unit}`,
      data: avgLine,
      borderColor: '#8e8e93',
      borderWidth: 1.5,
      borderDash: new Array(5, 5),
      pointRadius: 0,
      pointHoverRadius: 0,
      fill: false
    });
  }

  return new window.Chart(document.getElementById(canvasId), {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { boxWidth: 14, usePointStyle: false, font: { size: 12 } }
        },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label.split(':')[0]}: ${ctx.parsed.y} ${unit}`
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { maxRotation: 45, minRotation: 0, font: { size: 11 } }
        },
        y: {
          grace: '15%',
          grid: { color: '#f2f2f7' },
          ticks: { font: { size: 11 } }
        }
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

  const avgWeight = calcAvg('weight', 1);
  const avgMuscle = calcAvg('muscle', 1);
  const avgFat = calcAvg('fatPct', 1);
  const avgVisceral = calcAvg('visceral', 1);

  const reversedRecords = records.slice().reverse();

  container.innerHTML = `
    <div style="font-size:13px; color:#8e8e93; margin-top:12px;">
      Замеров: <b>${records.length}</b> (с ${first.date} по ${last.date})
    </div>

    <div class="grid">
      <div class="card">
        <div class="card-title">Вес (пред. / сред.)</div>
        <div class="card-val">${last.weight} кг</div>
        <div class="delta">${formatDelta(last.weight, prev.weight, 'кг', true)} <span style="color:#8e8e93">/ ср. ${avgWeight ?? '—'} кг</span></div>
      </div>
      <div class="card">
        <div class="card-title">Мышцы (пред. / сред.)</div>
        <div class="card-val">${last.muscle} кг</div>
        <div class="delta">${formatDelta(last.muscle, prev.muscle, 'кг', false)} <span style="color:#8e8e93">/ ср. ${avgMuscle ?? '—'} кг</span></div>
      </div>
      <div class="card">
        <div class="card-title">Жир (пред. / сред.)</div>
        <div class="card-val">${last.fatPct} %</div>
        <div class="delta">${formatDelta(last.fatPct, prev.fatPct, '%', true)} <span style="color:#8e8e93">/ ср. ${avgFat ?? '—'}%</span></div>
      </div>
      <div class="card">
        <div class="card-title">Висц. жир (пред. / сред.)</div>
        <div class="card-val">${last.visceral ?? '—'}</div>
        <div class="delta">${formatDelta(last.visceral, prev.visceral, '', true)} <span style="color:#8e8e93">/ ср. ${avgVisceral ?? '—'}</span></div>
      </div>
    </div>

    <div class="chart-box">
      <div class="card-title">Динамика веса (кг)</div>
      <canvas id="weightChart"></canvas>
    </div>

    <div class="chart-box">
      <div class="card-title">Процент жира (%)</div>
      <canvas id="fatChart"></canvas>
    </div>

    <div class="chart-box">
      <div class="card-title">Скелетные мышцы (кг)</div>
      <canvas id="muscleChart"></canvas>
    </div>

    <div class="chart-box">
      <div class="card-title">История замеров</div>
      <table>
        <thead>
          <tr><th>Дата</th><th>Вес</th><th>Мышцы</th><th>Жир</th><th>Вода</th></tr>
        </thead>
        <tbody>
          ${reversedRecords.map((r, i) => {
            const prevRec = reversedRecords[i + 1] || null;
            return `
              <tr>
                <td>${r.date}</td>
                <td>${colorCell(r.weight, prevRec?.weight, '', true, true)}</td>
                <td>${colorCell(r.muscle, prevRec?.muscle, '', false, false)}</td>
                <td>${colorCell(r.fatPct, prevRec?.fatPct, '%', true, false)}</td>
                <td>${colorCell(r.water, prevRec?.water, 'л', false, false)}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;

  if (!window.Chart) return;

  const shortLabels = records.map(r => r.date.slice(0, 5));

  charts.push(buildSingleMetricChart(
    'weightChart',
    shortLabels,
    records.map(r => r.weight),
    avgWeight,
    'Вес',
    'кг',
    '#1c1c1e',
    'rgba(28, 28, 30, 0.06)'
  ));

  charts.push(buildSingleMetricChart(
    'fatChart',
    shortLabels,
    records.map(r => r.fatPct),
    avgFat,
    'Жир',
    '%',
    '#ff5500',
    'rgba(255, 85, 0, 0.1)'
  ));

  charts.push(buildSingleMetricChart(
    'muscleChart',
    shortLabels,
    records.map(r => r.muscle),
    avgMuscle,
    'Мышцы',
    'кг',
    '#34c759',
    'rgba(52, 199, 89, 0.08)'
  ));
}

render();
