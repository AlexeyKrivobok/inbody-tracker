const STORAGE_KEY = 'ddx_inbody_records';
let records = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
let charts = [];
let libsReady = false;

const PDF_URLS = [
  'https://unpkg.com',
  'https://jsdelivr.net'
];
const WORKER_URLS = [
  'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
  'https://jsdelivr.net'
];
const CHART_URLS = [
  'https://unpkg.com',
  'https://jsdelivr.net'
];

function loadScriptWithFallback(urls) {
  return new Promise((resolve, reject) => {
    let index = 0;
    function tryNext() {
      if (index >= urls.length) return reject(new Error('Не удалось загрузить библиотеку'));
      const script = document.createElement('script');
      script.src = urls[index];
      script.async = true;
      script.onload = () => resolve(index);
      script.onerror = () => {
        script.remove();
        index++;
        tryNext();
      };
      document.head.appendChild(script);
    }
    tryNext();
  });
}

async function initLibraries() {
  const statusEl = document.getElementById('status');
  statusEl.textContent = 'Подготовка модулей...';
  try {
    const pdfIdx = await loadScriptWithFallback(PDF_URLS);
    await loadScriptWithFallback(CHART_URLS);
    if (window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER_URLS[pdfIdx];
      libsReady = true;
      statusEl.textContent = '';
      render();
    }
  } catch (e) {
    statusEl.innerHTML = '<span style="color:#ff3b30">Не удалось загрузить модули графиков. Проверь Wi-Fi или VPN.</span>';
  }
}

document.getElementById('fileInput').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;

  if (!libsReady || !window.pdfjsLib) {
    alert('Модуль чтения PDF еще загружается или заблокирован сетью. Попробуй через Wi-Fi.');
    return;
  }

  const statusEl = document.getElementById('status');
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

function formatDelta(curr, prev, unit = '', inverse = false) {
  if (curr === null || prev === null) return '<span style="color:#8e8e93">—</span>';
  const diff = +(curr - prev).toFixed(2);
  if (diff === 0) return '<span style="color:#8e8e93">без изменений</span>';
  const sign = diff > 0 ? '+' : '';
  const isGood = inverse ? diff < 0 : diff > 0;
  const color = isGood ? '#34c759' : '#ff3b30';
  return `<span style="color:${color}">${sign}${diff} ${unit}</span>`;
}

function clearData() {
  if (confirm('Удалить все загруженные замеры?')) {
    records = [];
    localStorage.removeItem(STORAGE_KEY);
    render();
  }
}

function render() {
  const container = document.getElementById('content');
  charts.forEach(c => c.destroy());
  charts = [];

  if (!records.length) {
    container.innerHTML = '<div class="empty">Нажми кнопку выше и выбери PDF-файлы из папки в «Файлах» iPhone.<br><br>Данные хранятся только в памяти твоего устройства.</div>';
    return;
  }

  const last = records[records.length - 1];
  const prev = records.length > 1 ? records[records.length - 2] : last;
  const first = records[0];

  container.innerHTML = `
    <div style="font-size:13px; color:#8e8e93; margin-top:12px;">
      Замеров: <b>${records.length}</b> (с ${first.date} по ${last.date})
    </div>

    <div class="grid">
      <div class="card">
        <div class="card-title">Вес (пред. / всего)</div>
        <div class="card-val">${last.weight} кг</div>
        <div class="delta">${formatDelta(last.weight, prev.weight, 'кг')} / ${formatDelta(last.weight, first.weight, 'кг')}</div>
      </div>
      <div class="card">
        <div class="card-title">Мышцы</div>
        <div class="card-val">${last.muscle} кг</div>
        <div class="delta">${formatDelta(last.muscle, prev.muscle, 'кг')} / ${formatDelta(last.muscle, first.muscle, 'кг')}</div>
      </div>
      <div class="card">
        <div class="card-title">Жир</div>
        <div class="card-val">${last.fatPct} %</div>
        <div class="delta">${formatDelta(last.fatPct, prev.fatPct, '%', true)} / ${formatDelta(last.fatPct, first.fatPct, '%', true)}</div>
      </div>
      <div class="card">
        <div class="card-title">Висцеральный жир</div>
        <div class="card-val">${last.visceral ?? '—'}</div>
        <div class="delta">${formatDelta(last.visceral, prev.visceral, '', true)} / ${formatDelta(last.visceral, first.visceral, '', true)}</div>
      </div>
    </div>

    <div class="chart-box">
      <div class="card-title">Вес и Мышцы (кг)</div>
      <canvas id="massChart"></canvas>
    </div>

    <div class="chart-box">
      <div class="card-title">Процент жира (%)</div>
      <canvas id="fatChart"></canvas>
    </div>

    <div class="chart-box">
      <div class="card-title">История замеров</div>
      <table>
        <thead>
          <tr><th>Дата</th><th>Вес</th><th>Мышцы</th><th>Жир</th><th>Вода</th></tr>
        </thead>
        <tbody>
          ${[...records].reverse().map(r => `
            <tr>
              <td>${r.date}</td>
              <td><b>${r.weight}</b></td>
              <td>${r.muscle}</td>
              <td>${r.fatPct}%</td>
              <td>${r.water ?? '-'}л</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  if (!window.Chart) return;

  const labels = records.map(r => r.date);

  charts.push(new window.Chart(document.getElementById('massChart'), {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Вес (кг)', data: records.map(r => r.weight), borderColor: '#1c1c1e', tension: 0.3 },
        { label: 'Мышцы (кг)', data: records.map(r => r.muscle), borderColor: '#34c759', tension: 0.3 }
      ]
    },
    options: { responsive: true, plugins: { legend: { position: 'bottom' } } }
  }));

  charts.push(new window.Chart(document.getElementById('fatChart'), {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Жир (%)', data: records.map(r => r.fatPct), borderColor: '#ff5500', backgroundColor: 'rgba(255,85,0,0.1)', fill: true, tension: 0.3 }
      ]
    },
    options: { responsive: true, plugins: { legend: { display: false } } }
  }));
}

render();
initLibraries();
