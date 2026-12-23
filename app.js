const STORAGE_KEY = 'ddx_inbody_records';
const GOAL_KEY = 'ddx_inbody_goal';
const ACT_KEY = 'ddx_inbody_activity';
const STYLE_KEY = 'ddx_inbody_style';
const APP_VERSION = 'v4.1';

let records = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
let charts = new Array();
let activePeriod = 'last';
let selectedDate = null;
let userGoal = localStorage.getItem(GOAL_KEY) || 'recomp';
let userActivity = localStorage.getItem(ACT_KEY) || 'med';
let userStyle = localStorage.getItem(STYLE_KEY) || 'group';

function initHeaderBadge() {
  const h1 = document.querySelector('h1');
  if (h1 && !document.getElementById('verBadge')) {
    const titleSpan = h1.querySelector('span');
    if (titleSpan) {
      titleSpan.innerHTML = `Динамика тела <span id="verBadge" style="font-size:12px; font-weight:600; color:#8e8e93; background:#e5e5ea; padding:2px 7px; border-radius:6px; vertical-align:middle; margin-left:4px;">${APP_VERSION}</span>`;
    }
  }
}

function setPeriod(p) {
  activePeriod = p;
  if (p !== 'last' && p !== 'coach') selectedDate = null;
  render();
}

function setGoal(g) {
  userGoal = g;
  localStorage.setItem(GOAL_KEY, g);
  render();
}

function setActivity(a) {
  userActivity = a;
  localStorage.setItem(ACT_KEY, a);
  render();
}

function setStyle(s) {
  userStyle = s;
  localStorage.setItem(STYLE_KEY, s);
  render();
}

function selectRecord(dateStr) {
  selectedDate = dateStr;
  activePeriod = 'last';
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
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
  document.getElementById('status').textContent = `Удален замер: ${dateStr}`;
  render();
}

function getFilteredRecords() {
  if (!records.length || activePeriod === 'all' || activePeriod === 'last' || activePeriod === 'coach') return records;
  const lastTs = records.at(-1).timestamp;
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
        if (idx >= 0) records.splice(idx, 1, parsed);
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
  const file = e.target.files.item(0);
  if (!file) return;
  const statusEl = document.getElementById('status');

  try {
    const imported = JSON.parse(await file.text());
    if (!Array.isArray(imported)) throw new Error('Формат');

    let added = 0, updated = 0;
    for (const item of imported) {
      if (item && item.date && item.timestamp) {
        const idx = records.findIndex(r => r.date === item.date);
        if (idx >= 0) { records.splice(idx, 1, item); updated++; }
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
  const url = URL.createObjectURL(new Blob(new Array(JSON.stringify(records, null, 2)), { type: 'application/json' }));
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

function getStatusLabel(pct) {
  if (pct === null || pct === undefined) return 'Норма';
  if (pct < 90) return 'Ниже нормы';
  if (pct > 110) return 'Выше нормы';
  return 'Норма';
}

function extractLoosePairs(str) {
  const res = new Array();
  const rx = /(?:([\d.,]+)\s*кг(?:\s*(?:Норма|Ниже нормы|Выше нормы|Торс|Левая рука|Правая рука|Левая нога|Правая нога))*\s*\(?([\d.,]+)\s*%|([\d.,]+)\s*%(?:\s*(?:Норма|Ниже нормы|Выше нормы|Торс|Левая рука|Правая рука|Левая нога|Правая нога))*\s*([\d.,]+)\s*кг)/gi;
  let m;
  while ((m = rx.exec(str)) !== null) {
    const kg = m.at(1) ? parseNumber(m.at(1)) : parseNumber(m.at(4));
    const pct = m.at(1) ? parseNumber(m.at(2)) : parseNumber(m.at(3));
    if (kg !== null && pct !== null && kg > 0.05 && kg < 45 && pct > 20 && pct < 250) {
      res.push({ kg, pct, status: getStatusLabel(pct) });
    }
  }
  return res;
}

function parseSegments(text) {
  const idxF = text.indexOf('Содержание Жира');
  const idxM = text.indexOf('Содержание мышц');
  const startIdx = Math.max(idxF, idxM);
  const searchArea = startIdx !== -1 ? text.slice(startIdx) : text;

  const pairs = extractLoosePairs(searchArea);
  if (pairs.length < 10) return null;

  const p = pairs.slice(-10);
  const isNewFormat = text.includes('Левая рука');

  if (isNewFormat) {
    return {
      mLA: p.at(0), mRA: p.at(1), mTrunk: p.at(2), mLegsL: p.at(3), mRL: p.at(4),
      fLA: p.at(5), fRA: p.at(6), fTrunk: p.at(7), fLL: p.at(8), fRL: p.at(9)
    };
  }
  return {
    mLA: p.at(0), mRA: p.at(1), mTrunk: p.at(2), mLegsL: p.at(3), mRL: p.at(4),
    fLA: p.at(5), fTrunk: p.at(6), fRA: p.at(7), fLL: p.at(8), fRL: p.at(9)
  };
}

function parseDDXReport(rawText) {
  const text = rawText.replace(/\s+/g, ' ');
  const m = text.match(/Дата\s+(\d{2})\.(\d{2})\.(\d{2})/);
  if (!m) return null;

  const dateStr = `${m.at(1)}.${m.at(2)}.${m.at(3)}`;
  const timestamp = new Date(2000 + parseInt(m.at(3)), parseInt(m.at(2)) - 1, parseInt(m.at(1))).getTime();
  const grab = (rx) => { const res = text.match(rx); return res ? parseNumber(res.at(1)) : null; };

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
    seg: parseSegments(text)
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
    records = new Array();
    selectedDate = null;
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
        tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label.split(':').at(0)}: ${ctx.parsed.y} ${unit}` } }
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 45, font: { size: 11 } } },
        y: { grace: '15%', grid: { color: '#f2f2f7' }, ticks: { font: { size: 11 } } }
      }
    }
  });
}

function renderSegBlock(title, subInfo, items, inverse, baseColor) {
  return `
    <div class="chart-box">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <div class="card-title" style="margin:0;">${title}</div>
        <span style="font-size:11px; color:#8e8e93;">${subInfo}</span>
      </div>
      <div class="seg-grid">
        ${items.map(it => {
          const pct = it.curr ? it.curr.pct : 0;
          const barWidth = Math.min(100, Math.max(8, Math.round((pct / 130) * 100)));
          const status = it.curr ? (it.curr.status || getStatusLabel(pct)) : '';
          let barColor = baseColor;
          if (!inverse && pct < 90) barColor = '#ff9500';
          if (inverse && pct > 110) barColor = '#ff3b30';
          if (inverse && pct < 90) barColor = '#34c759';

          return `
            <div class="seg-item ${it.full ? 'full' : ''}">
              <div style="display:flex; justify-content:space-between; align-items:baseline; gap:4px;">
                <span class="seg-name" style="white-space:nowrap;">${it.name}</span>
                <span style="font-size:11px; color:#8e8e93; white-space:nowrap;">${status}</span>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:baseline; margin-top:4px;">
                <span class="seg-val" style="margin:0;">${it.curr ? it.curr.kg + ' кг' : '—'}</span>
                <span class="seg-sub" style="margin:0;">${formatDelta(it.curr?.kg, it.prev?.kg, 'кг', inverse)}</span>
              </div>
              <div style="width:100%; height:5px; background:#e5e5ea; border-radius:3px; overflow:hidden; margin-top:6px;">
                <div style="width:${barWidth}%; height:100%; background:${barColor}; border-radius:3px;"></div>
              </div>
              <div style="font-size:11px; color:#8e8e93; margin-top:4px; text-align:right;">
                ${it.curr ? pct + '% от нормы' : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderCoachTab() {
  const last = records.at(-1);
  const w = last.weight || 70;
  const m = last.muscle || 32;
  const f = last.fatPct || 15;
  const visc = last.visceral || 3;
  const bmr = last.bmr || Math.round(w * 23.5);

  const recent = records.slice(-4);
  const startRec = recent.at(0);
  const dW = recent.length > 1 ? +(last.weight - startRec.weight).toFixed(1) : 0;
  const dM = recent.length > 1 ? +(last.muscle - startRec.muscle).toFixed(1) : 0;
  const dF = recent.length > 1 ? +(last.fatPct - startRec.fatPct).toFixed(1) : 0;

  let trendTitle = 'Сбор начальной статистики';
  let trendText = 'Загрузи 2 и более отчетов для оценки скорости прогресса.';
  let trendColor = '#8e8e93';

  if (recent.length > 1) {
    if (dM > 0.2 && dF <= 0) {
      trendTitle = 'Качественная рекомпозиция';
      trendText = `За последние ${recent.length} замера мышцы выросли (+${dM} кг), а процент жира снизился (${dF}%). Текущий баланс нагрузок и питания работает отлично.`;
      trendColor = '#34c759';
    } else if (dM > 0.3 && dF > 0.5) {
      trendTitle = 'Набор веса с приростом жира';
      trendText = `Мышцы растут (+${dM} кг), но жир прибавляется быстрее (+${dF}%). Слегка урежь простые углеводы или добавь 1 сессию на эллипсе/велотренажере.`;
      trendColor = '#ff9500';
    } else if (dW < -0.5 && dM < -0.3) {
      trendTitle = 'Риск потери мышечной массы';
      trendText = `Вес снижается (${dW} кг), но уходят и мышцы (${dM} кг). На групповых тренировках (Body Pump / Make Body) держи хороший рабочий вес и не опускай рацион ниже ${bmr} ккал.`;
      trendColor = '#ff3b30';
    } else if (dF < -0.3 && dM >= -0.2) {
      trendTitle = 'Чистое жиросжигание';
      trendText = `Процент жира уверенно падает (${dF}%) при сохранении мышц (${dM >= 0 ? '+' + dM : dM} кг). Продолжай в том же темпе.`;
      trendColor = '#34c759';
    } else {
      trendTitle = 'Фаза плато / удержания';
      trendText = `Показатели стабильны (вес ${dW >= 0 ? '+' + dW : dW} кг, жир ${dF >= 0 ? '+' + dF : dF}%). Для сдвига прогресса скорректируй рацион на 150–200 ккал или добавь вес на штангу в Body Pump.`;
      trendColor = '#007aff';
    }
  }

  let actMult = 1.48;
  let actDesc = '2–3 тренировки в неделю + умеренная ходьба';
  if (userActivity === 'low') {
    actMult = 1.32;
    actDesc = '1–2 тренировки в неделю, в основном сидячий день';
  } else if (userActivity === 'high') {
    actMult = 1.65;
    actDesc = '4–5 тренировок в неделю и/или регулярные 10 000 шагов';
  }

  const tdee = Math.round(bmr * actMult);
  let targetKcal = tdee;
  let protPerKg = 1.8;
  let fatPerKg = 0.9;

  if (userGoal === 'cut') {
    targetKcal = Math.max(bmr, Math.round(tdee * 0.82));
    protPerKg = 2.0;
    fatPerKg = 0.8;
  } else if (userGoal === 'bulk') {
    targetKcal = Math.round(tdee * 1.12);
    protPerKg = 1.8;
    fatPerKg = 1.0;
  }

  const protG = Math.round(w * protPerKg);
  const fatG = Math.round(w * fatPerKg);
  const carbG = Math.max(60, Math.round((targetKcal - protG * 4 - fatG * 9) / 4));

  let splitTitle = '';
  let splitPlan = new Array();

  if (userStyle === 'group') {
    if (userGoal === 'cut') {
      splitTitle = 'Групповые программы + кардио: Снижение жира';
      splitPlan = new Array(
        'Силовые групповые (2 раза/нед — Body Pump или Make Body): дают многоповторный метаболический отклик и удерживают мышцы на дефиците. Не гонись за максимальным темпом в ущерб технике.',
        'Кор и стабилизация (1 раз/нед — Core): укрепляет глубокие мышцы живота и спины, улучшает осанку и визуально подтягивает талию.',
        'Кардио-тренажеры (1–2 раза/нед): эллипс или велотренажер по 35–45 мин в спокойном темпе (пульс 120–135 уд/мин) после тренировки или в отдельный день.',
        'Бытовая активность: в дни без зала старайся добирать 10 000 шагов — это главный безопасный инструмент расхода жира без переутомления.'
      );
    } else if (userGoal === 'bulk') {
      splitTitle = 'Групповые программы + эллипс: Набор мышечной массы';
      splitPlan = new Array(
        'Приоритет на Body Pump (2–3 раза/нед): это главный инструмент роста мышц в групповом формате. Плавно увеличивай вес дисков на штанге (присед, грудь, спина) каждые 2–3 недели.',
        'Make Body и Core (1 раз/нед): используй для проработки стабилизаторов, но не ставь подряд перед тяжелым Body Pump, чтобы мышцы успевали восстанавливаться.',
        'Кардио и шаги: сократи длинный эллипс/велотренажер до 15–20 мин легкой разминки/заминки, а 10 000 шагов используй для аппетита и восстановления, не уходя в дефицит калорий.',
        'Важный нюанс групповых: так как в Body Pump много повторений (60–100 за трек), для реального роста мышц критически важен профицит калорий (' + targetKcal + ' ккал) и достаток белка (' + protG + ' г).'
      );
    } else {
      splitTitle = 'Групповые программы + кардио: Рекомпозиция и тонус';
      splitPlan = new Array(
        'Силовой блок (2 раза/нед): 1 тренировка Body Pump (акцент на базовую силовую выносливость с весом) + 1 тренировка Make Body (функциональная нагрузка на все тело).',
        'Центр тела (1 раз/нед): занятие Core для укрепления пресса и поясницы — можно ставить в один день с легким кардио.',
        'Кардио-тренажеры (1–2 раза/нед): 30–40 мин на эллипсе или велотренажере на умеренном сопротивлении для тренировки сердца и выносливости.',
        'Активность вне зала: 8 000–10 000 шагов в свободные дни поддерживают расход энергии и ускоряют восстановление между групповыми.'
      );
    }
  } else {
    if (userGoal === 'cut') {
      splitTitle = 'Тренажерный зал: Снижение жира и защита мышц';
      splitPlan = new Array(
        'Силовые (3 раза/нед, Верх/Низ или Full Body): базовые упражнения 3×6–10 с рабочим весом, отдых 2–2.5 мин между подходами.',
        'Кардио (2–3 раза/нед): 35–45 мин на эллипсе, велотренажере или дорожке с уклоном в зоне пульса 120–135 уд/мин.',
        'Бытовая активность: 10 000 шагов ежедневно для стабильного дефицита без стресса для нервной системы.',
        'Контроль восстановления: не опускай калорийность ниже базового обмена (' + bmr + ' ккал).'
      );
    } else if (userGoal === 'bulk') {
      splitTitle = 'Тренажерный зал: Набор мышечной массы';
      splitPlan = new Array(
        'День 1 (Грудь + Спина): жим штанги/гантелей 4×6–8, тяга блока/штанги 4×8–10, разводка 3×12, пуловер 3×12.',
        'День 2 (Ноги): приседания или жим ногами 4×6–8, румынская тяга 3×8–10, сгибания ног 3×12, икры 4×12–15.',
        'День 3 (Плечи + Руки): жим гантелей сидя 4×8–10, махи в стороны 4×12–15, бицепс 3×10, трицепс 3×10.',
        'Двойная прогрессия: доводишь повторы до верхней границы диапазона, затем добавляешь +2.5 кг на снаряд.'
      );
    } else {
      splitTitle = 'Тренажерный зал: Рекомпозиция и тонус';
      splitPlan = new Array(
        'День 1 (Верх): жим лежа 3×8–10, тяга верхнего блока 3×10–12, жим сидя 3×10, горизонтальная тяга 3×10.',
        'День 2 (Низ + Кор): жим ногами или присед 4×8–10, румынская тяга 3×10, выпады 3×10 на ногу, пресс/планка 3 подхода.',
        'День 3 (Full Body): подтягивания/гравитрон 3×8–10, брусья 3×8–12, махи гантелями 3×12–15, сгибания ног 3×12.',
        'Кардио: 1–2 раза в неделю по 30 мин на эллипсе или велотренажере + 10 000 шагов в дни отдыха.'
      );
    }
  }

  const segNotes = new Array();
  let latestWithSeg = null;
  for (let i = records.length - 1; i >= 0; i--) {
    if (records.at(i).seg) { latestWithSeg = records.at(i); break; }
  }

  if (latestWithSeg && latestWithSeg.seg) {
    const s = latestWithSeg.seg;
    if (s.mLA && s.mRA) {
      const armDiff = Math.abs(s.mLA.pct - s.mRA.pct);
      if (armDiff >= 4) {
        const weakArm = s.mLA.pct < s.mRA.pct ? 'левая рука' : 'правая рука';
        const tip = userStyle === 'group'
          ? 'В Body Pump и Make Body следи, чтобы сильная рука не забирала нагрузку на себя при жимах и тягах штанги; при работе с гантелями бери вес по слабой руке.'
          : 'Используй гантели вместо штанги и начинай каждый подход со слабой руки.';
        segNotes.push(`<b>Асимметрия рук (${armDiff.toFixed(1)}%):</b> отстает ${weakArm}. ${tip}`);
      }
    }
    if (s.mLegsL && s.mRL) {
      const legDiff = Math.abs(s.mLegsL.pct - s.mRL.pct);
      if (legDiff >= 4) {
        const weakLeg = s.mLegsL.pct < s.mRL.pct ? 'левая нога' : 'правая нога';
        const tip = userStyle === 'group'
          ? 'На треках с выпадами в Body Pump / Make Body начинай подход с отстающей ноги и контролируй равный толчок обеими стопами в приседаниях.'
          : 'Добавь болгарские выпады или жим одной ногой, начиная с отстающей.';
        segNotes.push(`<b>Асимметрия ног (${legDiff.toFixed(1)}%):</b> отстает ${weakLeg}. ${tip}`);
      }
    }
    const zones = new Array(
      { name: 'руки', pct: s.mLA && s.mRA ? (s.mLA.pct + s.mRA.pct) / 2 : 100 },
      { name: 'торс', pct: s.mTrunk ? s.mTrunk.pct : 100 },
      { name: 'ноги', pct: s.mLegsL && s.mRL ? (s.mLegsL.pct + s.mRL.pct) / 2 : 100 }
    ).sort((a, b) => a.pct - b.pct);

    if (zones.at(0).pct < 96) {
      const zName = zones.at(0).name;
      const zTip = userStyle === 'group'
        ? (zName === 'руки' ? 'на треках бицепса/трицепса/плеч в Body Pump бери чуть более ощутимый вес, не халтуря на последних повторениях.'
          : zName === 'ноги' ? 'в приседаниях и выпадах на групповых держи полную амплитуду и постепенно добавляй вес на штангу.'
          : 'не пропускай тренировки Core и треки на спину/грудь в Body Pump.')
        : 'ставь упражнения на эту зону первыми в тренировке, пока запас сил максимальный.';
      segNotes.push(`<b>Отстающая зона — ${zName} (${zones.at(0).pct.toFixed(0)}% от нормы):</b> ${zTip}`);
    }
    if ((s.fTrunk && s.fTrunk.pct > 110) || visc >= 5) {
      segNotes.push(`<b>Жир в области торса (${s.fTrunk ? s.fTrunk.pct + '%' : ''}, висц. ${visc}):</b> тренировки Core укрепляют мышцы, но не сжигают жир локально — здесь лучше всего сработают регулярные 10 000 шагов, эллипс и контроль быстрых углеводов.`);
    }
  }

  if (!segNotes.length) {
    segNotes.push('Мышечный баланс по сегментам симметричный (разница между сторонами в пределах нормы). Твоя связка групповых тренировок, кардио и шагов дает равномерное развитие.');
  }

  const pillBtn = (active, label, onclick) =>
    `<button class="period-btn" style="background:${active ? '#ff5500' : '#e5e5ea'}; color:${active ? '#fff' : '#1c1c1e'}; border-radius:10px; padding:8px 4px; font-size:12px;" onclick="${onclick}">${label}</button>`;

  return `
    <div class="chart-box" style="margin-top:12px; padding:12px;">
      <div class="card-title" style="margin-bottom:6px;">1. Твоя цель</div>
      <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px;">
        ${pillBtn(userGoal === 'cut', 'Сброс жира', "setGoal('cut')")}
        ${pillBtn(userGoal === 'recomp', 'Удержание', "setGoal('recomp')")}
        ${pillBtn(userGoal === 'bulk', 'Набор массы', "setGoal('bulk')")}
      </div>

      <div class="card-title" style="margin:12px 0 6px 0;">2. Уровень активности (зал + 10К шагов)</div>
      <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px;">
        ${pillBtn(userActivity === 'low', 'Низкий (1–2)', "setActivity('low')")}
        ${pillBtn(userActivity === 'med', 'Средний (3–4)', "setActivity('med')")}
        ${pillBtn(userActivity === 'high', 'Высокий (5+)', "setActivity('high')")}
      </div>
      <div style="font-size:11px; color:#8e8e93; margin-top:5px;">${actDesc}</div>

      <div class="card-title" style="margin:12px 0 6px 0;">3. Формат тренировок</div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
        ${pillBtn(userStyle === 'group', 'Групповые + кардио', "setStyle('group')")}
        ${pillBtn(userStyle === 'gym', 'Тренажерный зал', "setStyle('gym')")}
      </div>
    </div>

    <div class="chart-box">
      <div style="display:flex; align-items:center; gap:8px; margin-bottom:6px;">
        <span style="width:10px; height:10px; border-radius:50%; background:${trendColor}; display:inline-block;"></span>
        <span style="font-size:15px; font-weight:700;">${trendTitle}</span>
      </div>
      <div style="font-size:13px; color:#3a3a3c; line-height:1.45;">${trendText}</div>
    </div>

    <div class="chart-box">
      <div class="card-title">Питание под цель (база ${bmr} ккал • расход ~${tdee} ккал)</div>
      <div style="font-size:24px; font-weight:700; margin:4px 0 10px 0;">${targetKcal} <span style="font-size:14px; font-weight:500; color:#8e8e93;">ккал / день</span></div>
      <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px;">
        <div class="seg-item" style="text-align:center;">
          <div class="seg-name">Белки</div>
          <div class="seg-val" style="color:#34c759;">${protG} г</div>
          <div style="font-size:11px; color:#8e8e93;">${protPerKg} г/кг</div>
        </div>
        <div class="seg-item" style="text-align:center;">
          <div class="seg-name">Жиры</div>
          <div class="seg-val" style="color:#ff9500;">${fatG} г</div>
          <div style="font-size:11px; color:#8e8e93;">${fatPerKg} г/кг</div>
        </div>
        <div class="seg-item" style="text-align:center;">
          <div class="seg-name">Углеводы</div>
          <div class="seg-val" style="color:#007aff;">${carbG} г</div>
          <div style="font-size:11px; color:#8e8e93;">энергия</div>
        </div>
      </div>
    </div>

    <div class="chart-box">
      <div class="card-title">Акценты по сегментам InBody</div>
      <div style="display:flex; flex-direction:column; gap:8px; margin-top:8px; font-size:13px; color:#3a3a3c; line-height:1.4;">
        ${segNotes.map(n => `<div style="background:#f9f9fb; padding:10px; border-radius:10px;">${n}</div>`).join('')}
      </div>
    </div>

    <div class="chart-box">
      <div class="card-title">${splitTitle}</div>
      <div style="display:flex; flex-direction:column; gap:8px; margin-top:8px; font-size:13px; color:#3a3a3c; line-height:1.4;">
        ${splitPlan.map(step => `<div style="padding-left:10px; border-left:3px solid #ff5500;">${step}</div>`).join('')}
      </div>
      <div style="font-size:11px; color:#8e8e93; margin-top:10px; line-height:1.35;">
        Рекомендации носят информационный характер; при наличии хронических заболеваний или травм скорректируй нагрузку со специалистом.
      </div>
    </div>
  `;
}

function render() {
  initHeaderBadge();
  const container = document.getElementById('content');
  charts.forEach(c => c.destroy());
  charts = new Array();

  if (!records.length) {
    container.innerHTML = '<div class="empty">Нажми кнопку выше и выбери PDF-файлы из папки в «Файлах» iPhone.<br><br>Данные хранятся только в памяти твоего устройства.</div>';
    return;
  }

  const isLastMode = activePeriod === 'last';
  const isCoachMode = activePeriod === 'coach';
  const viewRecords = getFilteredRecords();

  let targetIdx = viewRecords.length - 1;
  if (isLastMode && selectedDate) {
    const foundIdx = records.findIndex(r => r.date === selectedDate);
    if (foundIdx >= 0) targetIdx = foundIdx;
  }

  const last = isLastMode ? records.at(targetIdx) : viewRecords.at(-1);
  const prev = isLastMode
    ? (targetIdx > 0 ? records.at(targetIdx - 1) : last)
    : (viewRecords.length > 1 ? viewRecords.at(-2) : last);
  const first = isLastMode ? prev : viewRecords.at(0);

  const avgW = calcAvg(viewRecords, 'weight'), avgM = calcAvg(viewRecords, 'muscle');
  const avgF = calcAvg(viewRecords, 'fatPct'), avgV = calcAvg(viewRecords, 'visceral');
  const rev = records.slice().reverse();

  const firstTabLabel = (isLastMode && selectedDate && selectedDate !== records.at(-1).date) ? selectedDate.slice(0, 5) : 'Последний';

  const topTabsHTML = `
    <div class="period-bar" style="grid-template-columns: 1fr 0.85fr 0.85fr 1fr 0.95fr;">
      <button class="period-btn ${activePeriod === 'last' ? 'active' : ''}" onclick="setPeriod('last')">${firstTabLabel}</button>
      <button class="period-btn ${activePeriod === '3m' ? 'active' : ''}" onclick="setPeriod('3m')">3 мес</button>
      <button class="period-btn ${activePeriod === '6m' ? 'active' : ''}" onclick="setPeriod('6m')">6 мес</button>
      <button class="period-btn ${activePeriod === 'all' ? 'active' : ''}" onclick="setPeriod('all')">Всё время</button>
      <button class="period-btn ${activePeriod === 'coach' ? 'active' : ''}" style="${activePeriod === 'coach' ? 'color:#ff5500;' : ''}" onclick="setPeriod('coach')">Советы</button>
    </div>
  `;

  if (isCoachMode) {
    container.innerHTML = `${topTabsHTML}${renderCoachTab()}`;
    return;
  }

  let segCompareRec = isLastMode ? null : first;
  if (isLastMode && targetIdx > 0) {
    for (let i = targetIdx - 1; i >= 0; i--) {
      if (records.at(i).seg) { segCompareRec = records.at(i); break; }
    }
  } else if (!isLastMode && (!first.seg || first.date === last.date)) {
    for (let i = 0; i < viewRecords.length - 1; i++) {
      if (viewRecords.at(i).seg) { segCompareRec = viewRecords.at(i); break; }
    }
  }

  let segHTML = '';
  if (last.seg) {
    const s = last.seg;
    const p = (segCompareRec && segCompareRec.seg && segCompareRec.date !== last.date) ? segCompareRec.seg : {};
    const segLabel = (segCompareRec && segCompareRec.seg && segCompareRec.date !== last.date) ? `изм. с ${segCompareRec.date}` : 'нет базы для ср.';

    segHTML = renderSegBlock('Сегменты: Мышцы', segLabel, new Array(
      { name: 'Левая рука', curr: s.mLA, prev: p.mLA },
      { name: 'Правая рука', curr: s.mRA, prev: p.mRA },
      { name: 'Торс', curr: s.mTrunk, prev: p.mTrunk, full: true },
      { name: 'Левая нога', curr: s.mLegsL, prev: p.mLegsL },
      { name: 'Правая нога', curr: s.mRL, prev: p.mRL }
    ), false, '#34c759') + renderSegBlock('Сегменты: Жир', segLabel, new Array(
      { name: 'Левая рука', curr: s.fLA, prev: p.fLA },
      { name: 'Правая рука', curr: s.fRA, prev: p.fRA },
      { name: 'Торс', curr: s.fTrunk, prev: p.fTrunk, full: true },
      { name: 'Левая нога', curr: s.fLL, prev: p.fLL },
      { name: 'Правая нога', curr: s.fRL, prev: p.fRL }
    ), true, '#ff5500');
  } else {
    segHTML = '<div class="chart-box" style="font-size:13px; color:#8e8e93;">Для этого замера сегменты не загружены (загрузи PDF повторно).</div>';
  }

  const isCustomSelected = isLastMode && selectedDate && selectedDate !== records.at(-1).date;
  const resetBtnHTML = isCustomSelected
    ? `<button onclick="resetToLatest()" style="background:#e5e5ea; border:none; border-radius:6px; padding:3px 8px; font-size:11px; font-weight:600; color:#1c1c1e; cursor:pointer;">К последнему</button>`
    : '';

  const statusLine = isLastMode
    ? `<div style="display:flex; justify-content:space-between; align-items:center; margin-top:12px;">
         <div style="font-size:13px; color:#8e8e93;">Замер от <b>${last.date}</b>${targetIdx > 0 ? ` • изм. с ${prev.date}` : ''}</div>
         ${resetBtnHTML}
       </div>`
    : `<div style="font-size:13px; color:#8e8e93; margin-top:12px;">Замеров: <b>${viewRecords.length}</b> (${first.date} – ${last.date}) • <span style="font-size:12px;">пред. / сред.</span></div>`;

  const avgSpan = (val, suffix = '') => isLastMode ? '' : ` <span style="color:#8e8e93">/ ср. ${val ?? '—'}${suffix}</span>`;

  const chartsHTML = isLastMode ? '' : `
    <div class="chart-box"><div class="card-title">Динамика веса (кг)</div><canvas id="weightChart"></canvas></div>
    <div class="chart-box"><div class="card-title">Процент жира (%)</div><canvas id="fatChart"></canvas></div>
    <div class="chart-box"><div class="card-title">Скелетные мышцы (кг)</div><canvas id="muscleChart"></canvas></div>
  `;

  container.innerHTML = `
    ${topTabsHTML}
    ${statusLine}
    <div class="grid">
      <div class="card"><div class="card-title">Вес</div><div class="card-val">${last.weight} кг</div><div class="delta">${formatDelta(last.weight, prev.weight, 'кг', true)}${avgSpan(avgW)}</div></div>
      <div class="card"><div class="card-title">Мышцы</div><div class="card-val">${last.muscle} кг</div><div class="delta">${formatDelta(last.muscle, prev.muscle, 'кг', false)}${avgSpan(avgM)}</div></div>
      <div class="card"><div class="card-title">Жир</div><div class="card-val">${last.fatPct} %</div><div class="delta">${formatDelta(last.fatPct, prev.fatPct, '%', true)}${avgSpan(avgF, '%')}</div></div>
      <div class="card"><div class="card-title">Висц. жир</div><div class="card-val">${last.visceral ?? '—'}</div><div class="delta">${formatDelta(last.visceral, prev.visceral, '', true)}${avgSpan(avgV)}</div></div>
    </div>
    ${chartsHTML}
    ${segHTML}
    <div class="chart-box">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <div class="card-title" style="margin:0;">История замеров</div>
        <span style="font-size:11px; color:#8e8e93;">нажми для просмотра</span>
      </div>
      <table>
        <thead><tr><th>Дата</th><th>Вес</th><th>Мышцы</th><th>Жир</th><th>Вода</th><th style="width:24px;"></th></tr></thead>
        <tbody>
          ${rev.map((r, i) => {
            const p = rev.at(i + 1) || null;
            const isSelected = isLastMode && r.date === last.date;
            const rowBg = isSelected ? 'background:rgba(255,85,0,0.08);' : '';
            return `<tr onclick="selectRecord('${r.date}')" style="cursor:pointer; ${rowBg}">
              <td style="${isSelected ? 'font-weight:700; color:#ff5500;' : ''}">${r.date}</td>
              <td>${colorCell(r.weight, p?.weight, '', true, true)}</td>
              <td>${colorCell(r.muscle, p?.muscle, '', false, false)}</td>
              <td>${colorCell(r.fatPct, p?.fatPct, '%', true, false)}</td>
              <td>${colorCell(r.water, p?.water, 'л', false, false)}</td>
              <td style="text-align:right;"><button onclick="deleteRecord('${r.date}', event)" style="background:none; border:none; color:#c7c7cc; font-size:14px; padding:2px 6px; cursor:pointer;" title="Удалить">✕</button></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <div style="text-align:center; font-size:11px; color:#aeaeb2; margin-top:16px;">InBody DDX Трекер • ${APP_VERSION}</div>
  `;

  if (!window.Chart || isLastMode) return;
  const labels = viewRecords.map(r => r.date.slice(0, 5));
  charts.push(buildSingleMetricChart('weightChart', labels, viewRecords.map(r => r.weight), avgW, 'Вес', 'кг', '#1c1c1e', 'rgba(28,28,30,0.06)'));
  charts.push(buildSingleMetricChart('fatChart', labels, viewRecords.map(r => r.fatPct), avgF, 'Жир', '%', '#ff5500', 'rgba(255,85,0,0.1)'));
  charts.push(buildSingleMetricChart('muscleChart', labels, viewRecords.map(r => r.muscle), avgM, 'Мышцы', 'кг', '#34c759', 'rgba(52,199,89,0.08)'));
}

initHeaderBadge();
render();
