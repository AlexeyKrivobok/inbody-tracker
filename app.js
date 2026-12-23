const STORAGE_KEY = 'ddx_inbody_records';
const GOAL_KEY = 'ddx_inbody_goal', ACT_KEY = 'ddx_inbody_activity', STYLE_KEY = 'ddx_inbody_style';
const GENDER_KEY = 'ddx_inbody_gender', GENDER_SRC_KEY = 'ddx_inbody_gender_src';
const APP_VERSION = 'v4.4';

let records = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
let charts = new Array(), activePeriod = 'last', selectedDate = null;
let userGoal = localStorage.getItem(GOAL_KEY) || 'recomp', userActivity = localStorage.getItem(ACT_KEY) || 'med';
let userStyle = localStorage.getItem(STYLE_KEY) || 'group', userGender = localStorage.getItem(GENDER_KEY) || 'male';
let genderSource = localStorage.getItem(GENDER_SRC_KEY) || 'manual';

function el(name, attrs, body) {
  return `<${name}${attrs ? ' ' + attrs : ''}>${body || ''}</${name}>`;
}

function initHeaderBadge() {
  const span = document.querySelector('h1 span');
  if (span && !document.getElementById('verBadge')) {
    span.innerHTML = 'Динамика тела ' + el('span', 'id="verBadge" style="font-size:12px;font-weight:600;color:#8e8e93;background:#e5e5ea;padding:2px 7px;border-radius:6px;vertical-align:middle;margin-left:4px;"', APP_VERSION);
  }
}

function setPeriod(p) { activePeriod = p; if (p !== 'last' && p !== 'coach') selectedDate = null; render(); }
function setGoal(g) { userGoal = g; localStorage.setItem(GOAL_KEY, g); render(); }
function setActivity(a) { userActivity = a; localStorage.setItem(ACT_KEY, a); render(); }
function setStyle(s) { userStyle = s; localStorage.setItem(STYLE_KEY, s); render(); }
function setGender(gen) { userGender = gen; genderSource = 'manual'; localStorage.setItem(GENDER_KEY, gen); localStorage.setItem(GENDER_SRC_KEY, 'manual'); render(); }

function syncGenderFromRecords() {
  for (let i = records.length - 1; i >= 0; i--) {
    const g = records.at(i).gender;
    if (g === 'male' || g === 'female') {
      userGender = g; genderSource = 'pdf';
      localStorage.setItem(GENDER_KEY, g); localStorage.setItem(GENDER_SRC_KEY, 'pdf');
      return;
    }
  }
}

function selectRecord(d) { selectedDate = d; activePeriod = 'last'; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
function resetToLatest() { selectedDate = null; activePeriod = 'last'; render(); }
function deleteRecord(d, e) {
  if (e) e.stopPropagation();
  if (!confirm(`Удалить замер от ${d}?`)) return;
  records = records.filter(r => r.date !== d);
  if (selectedDate === d) selectedDate = null;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  document.getElementById('status').textContent = `Удален замер: ${d}`;
  render();
}

function getFilteredRecords() {
  if (!records.length || activePeriod === 'all' || activePeriod === 'last' || activePeriod === 'coach') return records;
  const cutoff = records.at(-1).timestamp - (activePeriod === '3m' ? 92 : 183) * 86400000;
  const res = records.filter(r => r.timestamp >= cutoff);
  return res.length ? res : records;
}

document.getElementById('fileInput').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;
  const statusEl = document.getElementById('status');
  if (!window.pdfjsLib) { statusEl.innerHTML = el('span', 'style="color:#ff3b30"', 'Ошибка: pdf.min.mjs не найден.'); return; }
  statusEl.textContent = `Обработка файлов: ${files.length}...`;
  let added = 0;
  for (const file of files) {
    try {
      const buf = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      const content = await (await pdf.getPage(1)).getTextContent();
      const parsed = parseDDXReport(content.items.map(i => i.str).join(' '));
      if (parsed && parsed.date) {
        const idx = records.findIndex(r => r.date === parsed.date);
        if (idx >= 0) records.splice(idx, 1, parsed); else records.push(parsed);
        added++;
      }
    } catch (err) { console.error(err); }
  }
  records.sort((a, b) => a.timestamp - b.timestamp);
  syncGenderFromRecords();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  e.target.value = '';
  statusEl.textContent = added ? `Загружено отчетов: ${added}` : 'Не распознан формат PDF';
  render();
});

document.getElementById('backupInput').addEventListener('change', async (e) => {
  const file = e.target.files.item(0);
  if (!file) return;
  const statusEl = document.getElementById('status');
  try {
    const imported = JSON.parse(await file.text());
    if (!Array.isArray(imported)) throw new Error();
    let added = 0, updated = 0;
    for (const item of imported) {
      if (item && item.date && item.timestamp) {
        const idx = records.findIndex(r => r.date === item.date);
        if (idx >= 0) { records.splice(idx, 1, item); updated++; } else { records.push(item); added++; }
      }
    }
    records.sort((a, b) => a.timestamp - b.timestamp);
    syncGenderFromRecords();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    statusEl.textContent = `Бэкап: +${added} новых, обновлено ${updated}`;
    render();
  } catch (err) { statusEl.innerHTML = el('span', 'style="color:#ff3b30"', 'Ошибка файла бэкапа.'); }
  e.target.value = '';
});

function exportBackup() {
  const statusEl = document.getElementById('status');
  if (!records.length) { statusEl.textContent = 'Нет данных для бэкапа'; return; }
  const d = new Date(), name = `inbody-backup-${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getFullYear()).slice(-2)}.json`;
  const url = URL.createObjectURL(new Blob(new Array(JSON.stringify(records, null, 2)), { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
  statusEl.textContent = `Сохранен: ${name}`;
}
function parseNumber(s) { return s ? parseFloat(s.replace(',', '.')) : null; }
function getStatusLabel(p) { return p === null ? 'Норма' : p < 90 ? 'Ниже нормы' : p > 110 ? 'Выше нормы' : 'Норма'; }
function detectGender(t) { return (/Пол\s*Жен|Женский/i.test(t)) ? 'female' : (/Пол\s*Муж|Мужской/i.test(t)) ? 'male' : null; }

function parseSegments(text) {
  const sIdx = Math.max(text.indexOf('Содержание Жира'), text.indexOf('Содержание мышц'));
  const area = sIdx !== -1 ? text.slice(sIdx) : text;
  const res = new Array();
  const rx = /(?:([\d.,]+)\s*кг(?:\s*(?:Норма|Ниже нормы|Выше нормы|Торс|Левая рука|Правая рука|Левая нога|Правая нога))*\s*\(?([\d.,]+)\s*%|([\d.,]+)\s*%(?:\s*(?:Норма|Ниже нормы|Выше нормы|Торс|Левая рука|Правая рука|Левая нога|Правая нога))*\s*([\d.,]+)\s*кг)/gi;
  let m;
  while ((m = rx.exec(area)) !== null) {
    const kg = m.at(1) ? parseNumber(m.at(1)) : parseNumber(m.at(4));
    const pct = m.at(1) ? parseNumber(m.at(2)) : parseNumber(m.at(3));
    if (kg > 0.05 && kg < 45 && pct > 20 && pct < 250) res.push({ kg, pct, status: getStatusLabel(pct) });
  }
  if (res.length < 10) return null;
  const p = res.slice(-10);
  return text.includes('Левая рука')
    ? { mLA: p.at(0), mRA: p.at(1), mTrunk: p.at(2), mLegsL: p.at(3), mRL: p.at(4), fLA: p.at(5), fRA: p.at(6), fTrunk: p.at(7), fLL: p.at(8), fRL: p.at(9) }
    : { mLA: p.at(0), mRA: p.at(1), mTrunk: p.at(2), mLegsL: p.at(3), mRL: p.at(4), fLA: p.at(5), fTrunk: p.at(6), fRA: p.at(7), fLL: p.at(8), fRL: p.at(9) };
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

function calcAvg(list, k) { const v = list.map(r => r[k]).filter(x => x !== null && !isNaN(x)); return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : null; }
function formatDelta(c, p, u = '', inv = false) {
  if (c == null || p == null) return el('span', 'style="color:#8e8e93"', '—');
  const d = +(c - p).toFixed(2);
  if (d === 0) return el('span', 'style="color:#1c1c1e"', 'без изм.');
  return el('span', `style="color:${(inv ? d < 0 : d > 0) ? '#34c759' : '#ff3b30'}"`, `${d > 0 ? '+' : ''}${d} ${u}`);
}
function colorCell(c, p, s = '', inv = false, b = false) {
  if (c == null) return el('span', 'style="color:#8e8e93"', '-');
  let col = '#1c1c1e';
  if (p != null) { const d = +(c - p).toFixed(2); if (d !== 0) col = (inv ? d < 0 : d > 0) ? '#34c759' : '#ff3b30'; }
  return el('span', `style="color:${col};font-weight:${col !== '#1c1c1e' ? '600' : 'normal'}"`, b ? el('b', '', `${c}${s}`) : `${c}${s}`);
}
function clearData() { if (confirm('Удалить все замеры?')) { records = new Array(); selectedDate = null; localStorage.removeItem(STORAGE_KEY); document.getElementById('status').textContent = ''; render(); } }
function buildSingleMetricChart(id, labels, data, avg, name, unit, color, fill) {
  const ds = new Array({ label: `${name} (${unit})`, data, borderColor: color, backgroundColor: fill, borderWidth: 2.5, pointRadius: 4, pointBackgroundColor: color, fill: true, tension: 0.25 });
  if (avg !== null) ds.push({ label: `Среднее: ${avg} ${unit}`, data: labels.map(() => avg), borderColor: '#8e8e93', borderWidth: 1.5, borderDash: new Array(5, 5), pointRadius: 0, fill: false });
  return new window.Chart(document.getElementById(id), { type: 'line', data: { labels, datasets: ds }, options: { responsive: true, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 14, font: { size: 12 } } } }, scales: { x: { grid: { display: false }, ticks: { maxRotation: 45, font: { size: 11 } } }, y: { grace: '15%', grid: { color: '#f2f2f7' }, ticks: { font: { size: 11 } } } } } });
}

function renderSegBlock(title, sub, items, inv, baseCol) {
  const cards = items.map(it => {
    const pct = it.curr ? it.curr.pct : 0, w = Math.min(100, Math.max(8, Math.round((pct / 130) * 100))), st = it.curr ? (it.curr.status || getStatusLabel(pct)) : '';
    let col = baseCol; if (!inv && pct < 90) col = '#ff9500'; if (inv && pct > 110) col = '#ff3b30'; if (inv && pct < 90) col = '#34c759';
    const top = el('div', 'style="display:flex;justify-content:space-between;align-items:baseline;gap:4px;"', el('span', 'class="seg-name" style="white-space:nowrap;"', it.name) + el('span', 'style="font-size:11px;color:#8e8e93;white-space:nowrap;"', st));
    const mid = el('div', 'style="display:flex;justify-content:space-between;align-items:baseline;margin-top:4px;"', el('span', 'class="seg-val" style="margin:0;"', it.curr ? it.curr.kg + ' кг' : '—') + el('span', 'class="seg-sub" style="margin:0;"', formatDelta(it.curr?.kg, it.prev?.kg, 'кг', inv)));
    const bar = el('div', 'style="width:100%;height:5px;background:#e5e5ea;border-radius:3px;overflow:hidden;margin-top:6px;"', el('div', `style="width:${w}%;height:100%;background:${col};border-radius:3px;"`));
    const bot = el('div', 'style="font-size:11px;color:#8e8e93;margin-top:4px;text-align:right;"', it.curr ? pct + '% от нормы' : '');
    return el('div', `class="seg-item ${it.full ? 'full' : ''}"`, top + mid + bar + bot);
  }).join('');
  return el('div', 'class="chart-box"', el('div', 'style="display:flex;justify-content:space-between;margin-bottom:8px;"', el('div', 'class="card-title" style="margin:0;"', title) + el('span', 'style="font-size:11px;color:#8e8e93;"', sub)) + el('div', 'class="seg-grid"', cards));
}

function render() {
  initHeaderBadge();
  const container = document.getElementById('content');
  charts.forEach(c => c.destroy()); charts = new Array();
  if (!records.length) { container.innerHTML = el('div', 'class="empty"', 'Нажми кнопку выше и выбери PDF-файлы из папки в «Файлах» iPhone.'); return; }

  const isLast = activePeriod === 'last', isCoach = activePeriod === 'coach', view = getFilteredRecords();
  let tIdx = view.length - 1;
  if (isLast && selectedDate) { const fIdx = records.findIndex(r => r.date === selectedDate); if (fIdx >= 0) tIdx = fIdx; }
  const last = isLast ? records.at(tIdx) : view.at(-1);
  const prev = isLast ? (tIdx > 0 ? records.at(tIdx - 1) : last) : (view.length > 1 ? view.at(-2) : last);
  const first = isLast ? prev : view.at(0);
  const avgW = calcAvg(view, 'weight'), avgM = calcAvg(view, 'muscle'), avgF = calcAvg(view, 'fatPct'), avgV = calcAvg(view, 'visceral');
  const rev = records.slice().reverse();
  const fTab = (isLast && selectedDate && selectedDate !== records.at(-1).date) ? selectedDate.slice(0, 5) : 'Последний';

  const tBtn = (id, lbl, extra = '') => el('button', `class="period-btn ${activePeriod === id ? 'active' : ''}"${extra} onclick="setPeriod('${id}')"`, lbl);
  const tabs = el('div', 'class="period-bar" style="grid-template-columns:1fr 0.85fr 0.85fr 1fr 0.95fr;"', tBtn('last', fTab) + tBtn('3m', '3 мес') + tBtn('6m', '6 мес') + tBtn('all', 'Всё время') + tBtn('coach', 'Советы', isCoach ? ' style="color:#ff5500;"' : ''));
  if (isCoach) { container.innerHTML = tabs + (typeof renderCoachTab === 'function' ? renderCoachTab() : el('div', 'class="chart-box"', 'Загрузка модуля советов...')); return; }

  let segCmp = isLast ? null : first;
  if (isLast && tIdx > 0) { for (let i = tIdx - 1; i >= 0; i--) if (records.at(i).seg) { segCmp = records.at(i); break; } }
  else if (!isLast && (!first.seg || first.date === last.date)) { for (let i = 0; i < view.length - 1; i++) if (view.at(i).seg) { segCmp = view.at(i); break; } }

  let segHTML = el('div', 'class="chart-box" style="font-size:13px;color:#8e8e93;"', 'Для этого замера сегменты не загружены.');
  if (last.seg) {
    const s = last.seg, p = (segCmp && segCmp.seg && segCmp.date !== last.date) ? segCmp.seg : {}, lbl = p.mLA ? `изм. с ${segCmp.date}` : 'нет базы';
    segHTML = renderSegBlock('Сегменты: Мышцы', lbl, new Array({ name: 'Левая рука', curr: s.mLA, prev: p.mLA }, { name: 'Правая рука', curr: s.mRA, prev: p.mRA }, { name: 'Торс', curr: s.mTrunk, prev: p.mTrunk, full: true }, { name: 'Левая нога', curr: s.mLegsL, prev: p.mLegsL }, { name: 'Правая нога', curr: s.mRL, prev: p.mRL }), false, '#34c759')
      + renderSegBlock('Сегменты: Жир', lbl, new Array({ name: 'Левая рука', curr: s.fLA, prev: p.fLA }, { name: 'Правая рука', curr: s.fRA, prev: p.fRA }, { name: 'Торс', curr: s.fTrunk, prev: p.fTrunk, full: true }, { name: 'Левая нога', curr: s.fLL, prev: p.fLL }, { name: 'Правая нога', curr: s.fRL, prev: p.fRL }), true, '#ff5500');
  }

  const rstBtn = (isLast && selectedDate && selectedDate !== records.at(-1).date) ? el('button', 'onclick="resetToLatest()" style="background:#e5e5ea;border:none;border-radius:6px;padding:3px 8px;font-size:11px;font-weight:600;"', 'К последнему') : '';
  const stLine = isLast ? el('div', 'style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;"', el('div', 'style="font-size:13px;color:#8e8e93;"', `Замер от <b>${last.date}</b>${tIdx > 0 ? ` • изм. с ${prev.date}` : ''}`) + rstBtn) : el('div', 'style="font-size:13px;color:#8e8e93;margin-top:12px;"', `Замеров: <b>${view.length}</b> (${first.date} – ${last.date}) • пред. / сред.`);
  const avgS = (v, u = '') => isLast ? '' : ' ' + el('span', 'style="color:#8e8e93"', `/ ср. ${v ?? '—'}${u}`);
  const chBox = (t, id) => el('div', 'class="chart-box"', el('div', 'class="card-title"', t) + el('canvas', `id="${id}"`));
  const chHTML = isLast ? '' : chBox('Динамика веса (кг)', 'weightChart') + chBox('Процент жира (%)', 'fatChart') + chBox('Скелетные мышцы (кг)', 'muscleChart');

  const kpi = (t, v, d) => el('div', 'class="card"', el('div', 'class="card-title"', t) + el('div', 'class="card-val"', v) + el('div', 'class="delta"', d));
  const cardsGrid = el('div', 'class="grid"', kpi('Вес', `${last.weight} кг`, formatDelta(last.weight, prev.weight, 'кг', true) + avgS(avgW)) + kpi('Мышцы', `${last.muscle} кг`, formatDelta(last.muscle, prev.muscle, 'кг', false) + avgS(avgM)) + kpi('Жир', `${last.fatPct} %`, formatDelta(last.fatPct, prev.fatPct, '%', true) + avgS(avgF, '%')) + kpi('Висц. жир', `${last.visceral ?? '—'}`, formatDelta(last.visceral, prev.visceral, '', true) + avgS(avgV)));

  let rows = '';
  for (let i = 0; i < rev.length; i++) {
    const r = rev.at(i), p = rev.at(i + 1) || null, sel = isLast && r.date === last.date;
    const delBtn = el('button', `onclick="deleteRecord('${r.date}', event)" style="background:none;border:none;color:#c7c7cc;font-size:14px;padding:2px 6px;"`, '✕');
    rows += el('tr', `onclick="selectRecord('${r.date}')" style="cursor:pointer;${sel ? 'background:rgba(255,85,0,0.08);' : ''}"`, el('td', sel ? 'style="font-weight:700;color:#ff5500;"' : '', r.date) + el('td', '', colorCell(r.weight, p?.weight, '', true, true)) + el('td', '', colorCell(r.muscle, p?.muscle, '', false, false)) + el('td', '', colorCell(r.fatPct, p?.fatPct, '%', true, false)) + el('td', '', colorCell(r.water, p?.water, 'л', false, false)) + el('td', 'style="text-align:right;"', delBtn));
  }

  const histBox = el('div', 'class="chart-box"', el('div', 'style="display:flex;justify-content:space-between;"', el('div', 'class="card-title" style="margin:0;"', 'История замеров') + el('span', 'style="font-size:11px;color:#8e8e93;"', 'нажми для просмотра')) + el('table', '', el('thead', '', el('tr', '', el('th','','Дата') + el('th','','Вес') + el('th','','Мышцы') + el('th','','Жир') + el('th','','Вода') + el('th','',''))) + el('tbody', '', rows)));
  const footer = el('div', 'style="text-align:center;font-size:11px;color:#aeaeb2;margin-top:16px;"', `InBody DDX Трекер • ${APP_VERSION}`);

  container.innerHTML = tabs + stLine + cardsGrid + chHTML + segHTML + histBox + footer;

  if (!window.Chart || isLast) return;
  const lbls = view.map(r => r.date.slice(0, 5));
  charts.push(buildSingleMetricChart('weightChart', lbls, view.map(r => r.weight), avgW, 'Вес', 'кг', '#1c1c1e', 'rgba(28,28,30,0.06)'));
  charts.push(buildSingleMetricChart('fatChart', lbls, view.map(r => r.fatPct), avgF, 'Жир', '%', '#ff5500', 'rgba(255,85,0,0.1)'));
  charts.push(buildSingleMetricChart('muscleChart', lbls, view.map(r => r.muscle), avgM, 'Мышцы', 'кг', '#34c759', 'rgba(52,199,89,0.08)'));
}

initHeaderBadge();
render();
