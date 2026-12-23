function tag(name, attrs, body) {
  return `<${name}${attrs ? ' ' + attrs : ''}>${body || ''}</${name}>`;
}

function renderCoachTab() {
  const last = records.at(-1);
  const isF = userGender === 'female';
  const w = last.weight || (isF ? 58 : 72);
  const f = last.fatPct || (isF ? 23 : 15);
  const visc = last.visceral || 3;
  const bmr = last.bmr || Math.round(w * (isF ? 21.5 : 23.5));
  const minFat = isF ? 17 : 10;

  const rec = records.slice(-4);
  const st = rec.at(0);
  const dW = rec.length > 1 ? +(last.weight - st.weight).toFixed(1) : 0;
  const dM = rec.length > 1 ? +(last.muscle - st.muscle).toFixed(1) : 0;
  const dF = rec.length > 1 ? +(last.fatPct - st.fatPct).toFixed(1) : 0;

  let tTitle = 'Сбор статистики', tText = 'Загрузи 2 и более отчетов для оценки прогресса.', tCol = '#8e8e93';
  if (rec.length > 1) {
    if (dM > 0.15 && dF <= 0) {
      tTitle = 'Качественная рекомпозиция'; tCol = '#34c759';
      tText = `Мышцы выросли (+${dM} кг), жир снизился (${dF}%). Отличный баланс.`;
    } else if (dM > 0.25 && dF > 0.5) {
      tTitle = 'Набор с приростом жира'; tCol = '#ff9500';
      tText = `Мышцы растут (+${dM} кг), но жир прибавляется (+${dF}%). Урежь быстрые углеводы.`;
    } else if (dW < -0.5 && dM < -0.25) {
      tTitle = 'Риск потери мышц'; tCol = '#ff3b30';
      tText = `Уходят мышцы (${dM} кг). Держи норму белка и не опускайся ниже ${bmr} ккал.`;
    } else if (dF < -0.3 && dM >= -0.2) {
      tTitle = 'Чистое жиросжигание'; tCol = '#34c759';
      tText = `Жир падает (${dF}%) при сохранении мышц (${dM >= 0 ? '+' + dM : dM} кг).`;
    } else {
      tTitle = 'Фаза плато / удержания'; tCol = '#007aff';
      tText = `Показатели стабильны (вес ${dW >= 0 ? '+' + dW : dW} кг, жир ${dF >= 0 ? '+' + dF : dF}%).`;
    }
  }

  let mult = isF ? 1.44 : 1.48, aDesc = '2–3 тренировки в неделю + умеренная ходьба';
  if (userActivity === 'low') { mult = isF ? 1.30 : 1.32; aDesc = '1–2 тренировки в неделю, сидячий день'; }
  else if (userActivity === 'high') { mult = isF ? 1.60 : 1.65; aDesc = '4–5 тренировок и/или регулярные 10 000 шагов'; }

  const tdee = Math.round(bmr * mult);
  let kcal = tdee, pKg = isF ? 1.7 : 1.8, fKg = isF ? 1.0 : 0.9;
  if (userGoal === 'cut') { kcal = Math.max(bmr, Math.round(tdee * (isF ? 0.84 : 0.82))); pKg = isF ? 1.9 : 2.0; fKg = isF ? 0.9 : 0.8; }
  else if (userGoal === 'bulk') { kcal = Math.round(tdee * (isF ? 1.10 : 1.12)); pKg = isF ? 1.7 : 1.8; fKg = isF ? 1.05 : 1.0; }

  const pG = Math.round(w * pKg), fG = Math.round(w * fKg);
  const cG = Math.max(55, Math.round((kcal - pG * 4 - fG * 9) / 4));
  const warn = (userGoal === 'cut' && f <= minFat)
    ? tag('div', 'style="background:rgba(255,59,48,0.1);border:1px solid #ff3b30;color:#c92a2a;padding:10px;border-radius:10px;font-size:12px;margin-top:10px;"',
      `<b>Внимание:</b> процент жира (${f}%) у нижней границы нормы (~${minFat}%). Рекомендуем режим «Удержание».`) : '';

  let s = null;
  for (let i = records.length - 1; i >= 0; i--) { if (records.at(i).seg) { s = records.at(i).seg; break; } }
  const legsP = (s && s.mLegsL && s.mRL) ? (s.mLegsL.pct + s.mRL.pct) / 2 : 100;
  const armsP = (s && s.mLA && s.mRA) ? (s.mLA.pct + s.mRA.pct) / 2 : 100;

  let spTitle = '', spPlan = new Array(), ddx = new Array();
  if (userStyle === 'group') {
    if (userGoal === 'cut') {
      spTitle = (isF ? 'Женский' : 'Мужской') + ' план (DDX + кардио): Сброс жира';
      spPlan = new Array(
        'Силовые классы (2 раза/нед — DDX Pump или ' + (isF ? '3D Ягодицы' : 'Make Body') + '): защита мышц на дефиците.',
        'Кор (1 раз/нед — Core): укрепление мышц пресса и поясницы.',
        'Кардио и шаги: эллипс/велотренажер 35–40 мин + 10 000 шагов в свободные дни (не ниже ' + bmr + ' ккал).'
      );
      ddx = new Array(
        { n: 'DDX Athletic (45–55 мин)', d: 'Интервальный функциональный тренинг на все тело — максимальный расход калорий.' },
        { n: 'Cycle / Сайклинг (45 мин)', d: 'Групповая велогонка под музыку — драйвовая замена велотренажеру.' },
        { n: isF ? '3D Ягодицы / DDX Pump' : 'DDX Pump / Make Body', d: 'Силовая работа с отягощениями для сохранения тонуса мышц.' }
      );
    } else if (userGoal === 'bulk') {
      spTitle = isF ? 'Женский план (DDX): Тонус и форма' : 'Мужской план (DDX): Набор массы';
      spPlan = isF ? new Array(
        'Низ и спина (2 раза/нед — 3D Ягодицы / Lower Body + DDX Pump): плавно повышай рабочие веса.',
        'Верх и кор (1 раз/нед — Upper Body или Core): осанка, плечи и подтянутый живот.',
        'Кардио и питание: эллипс 15 мин разминки, 8–10 тыс. шагов и профицит (' + kcal + ' ккал).'
      ) : new Array(
        'Приоритет на DDX Pump (2–3 раза/нед): плавно увеличивай вес дисков на штанге.',
        'Make Body и Core (1 раз/нед): не ставь подряд перед тяжелым DDX Pump.',
        'Кардио и питание: эллипс 15–20 мин, профицит (' + kcal + ' ккал) и норма белка (' + pG + ' г).'
      );
      ddx = isF ? new Array(
        { n: '3D Ягодицы / Lower Body', d: 'Прицельная проработка ягодичных мышц и ног.' },
        { n: 'DDX Pump (45–55 мин)', d: 'Силовая тренировка со штангой с регулируемым весом.' },
        { n: 'Upper Body / Core', d: 'Укрепление мышц спины, плеч и пресса.' }
      ) : new Array(
        { n: 'DDX Pump (45–55 мин)', d: 'Базовый силовой класс со штангой для роста мышц.' },
        { n: legsP < armsP ? 'Lower Body / 3D Ягодицы' : 'Upper Body (45 мин)', d: 'Акцент на отстающую по сегментам зону.' },
        { n: 'Core (30–45 мин)', d: 'Укрепление стабилизаторов корпуса.' }
      );
    } else {
      spTitle = (isF ? 'Женский' : 'Мужской') + ' план (DDX + кардио): Баланс';
      spPlan = new Array(
        'Силовой микс (2 раза/нед): DDX Pump + ' + (isF ? '3D Ягодицы / Make Body' : 'Make Body') + '.',
        'Центр тела (1 раз/нед): Core или DDX Pilates для мышц живота и спины.',
        'Кардио и шаги: эллипс/велотренажер 30–35 мин 1–2 раза/нед + 10 000 шагов.'
      );
      ddx = new Array(
        { n: 'DDX Pump + Make Body', d: 'Связка силовой выносливости и функционального тренинга.' },
        { n: 'DDX Athletic', d: 'Встряска организма при выходе на плато.' },
        { n: 'Core / DDX Pilates', d: 'Глубокие мышцы корпуса и здоровый позвоночник.' }
      );
    }
  } else {
    spTitle = (isF ? 'Женский сплит в зале: ' : 'Мужской сплит в зале: ') + (userGoal === 'cut' ? 'Сброс жира' : userGoal === 'bulk' ? 'Набор массы' : 'Рекомпозиция');
    spPlan = new Array(
      'Силовые (3 раза/нед, Верх/Низ или Full Body): базовые упражнения 3–4×8–12, отдых 1.5–2 мин.',
      isF ? 'Акцент: ягодичный мост, румынская тяга, тяга верхнего блока, жим гантелей (+1.25–2.5 кг).' : 'Акцент: жимы, тяги, присед/жим ногами, двойная прогрессия (+2.5 кг).',
      'Кардио и шаги: 2 сессии по 30–40 мин на эллипсе/дорожке + 10 000 шагов ежедневно.'
    );
  }

  const notes = new Array();
  if (s) {
    if (s.mLA && s.mRA && Math.abs(s.mLA.pct - s.mRA.pct) >= 4) notes.push(`<b>Асимметрия рук (${Math.abs(s.mLA.pct - s.mRA.pct).toFixed(1)}%):</b> отстает ${s.mLA.pct < s.mRA.pct ? 'левая рука' : 'правая рука'}. Бери вес гантелей по слабой стороне.`);
    if (s.mLegsL && s.mRL && Math.abs(s.mLegsL.pct - s.mRL.pct) >= 4) notes.push(`<b>Асимметрия ног (${Math.abs(s.mLegsL.pct - s.mRL.pct).toFixed(1)}%):</b> отстает ${s.mLegsL.pct < s.mRL.pct ? 'левая нога' : 'правая нога'}. Начинай выпады со слабой ноги.`);
    const z = new Array({ n: 'руки', p: armsP }, { n: 'торс', p: s.mTrunk ? s.mTrunk.pct : 100 }, { n: 'ноги', p: legsP }).sort((a, b) => a.p - b.p);
    if (z.at(0).p < 96) notes.push(`<b>Отстающая зона — ${z.at(0).n} (${z.at(0).p.toFixed(0)}%):</b> уделяй приоритетное внимание технике и весам на эту группу.`);
    if ((s.fTrunk && s.fTrunk.pct > 110) || visc >= 5) notes.push(`<b>Жир в области торса (висц. ${visc}):</b> локально жир на животе не сжигается — работают 10 000 шагов, эллипс/Cycle и дефицит сладкого.`);
  }
  if (!notes.length) notes.push('Мышечный баланс по сегментам симметричный. Текущий режим дает равномерное развитие.');

  const pill = (act, txt, fn) => tag('button', `class="period-btn" style="background:${act ? '#ff5500' : '#e5e5ea'};color:${act ? '#fff' : '#1c1c1e'};border-radius:10px;padding:8px 4px;font-size:12px;" onclick="${fn}"`, txt);
  const gBadge = genderSource === 'pdf' ? tag('span', 'style="font-size:11px;color:#34c759;font-weight:600;"', 'определен из PDF') : tag('span', 'style="font-size:11px;color:#8e8e93;"', 'выбран вручную');
  const grid = (cols, items) => tag('div', `style="display:grid;grid-template-columns:${cols};gap:6px;"`, items);
  const box = (inner, extra = '') => tag('div', `class="chart-box"${extra}`, inner);

  const ddxHtml = ddx.length ? box(tag('div', 'class="card-title"', 'Подходящие программы DDX Fitness') + tag('div', 'style="display:flex;flex-direction:column;gap:8px;margin-top:8px;"', ddx.map(c => tag('div', 'style="background:#f9f9fb;padding:10px;border-radius:10px;"', tag('div', 'style="font-size:13px;font-weight:700;color:#ff5500;"', c.n) + tag('div', 'style="font-size:12px;color:#3a3a3c;margin-top:3px;"', c.d))).join(''))) : '';

  const cfg = box(
    tag('div', 'style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"', tag('div', 'class="card-title" style="margin:0;"', '1. Профиль') + gBadge) +
    grid('1fr 1fr', pill(userGender === 'male', 'Мужчина', "setGender('male')") + pill(userGender === 'female', 'Женщина', "setGender('female')")) +
    tag('div', 'class="card-title" style="margin:12px 0 6px 0;"', '2. Цель') +
    grid('1fr 1fr 1fr', pill(userGoal === 'cut', 'Сброс жира', "setGoal('cut')") + pill(userGoal === 'recomp', 'Удержание', "setGoal('recomp')") + pill(userGoal === 'bulk', isF ? 'Тонус' : 'Набор', "setGoal('bulk')")) +
    tag('div', 'class="card-title" style="margin:12px 0 6px 0;"', '3. Активность (зал + 10К шагов)') +
    grid('1fr 1fr 1fr', pill(userActivity === 'low', 'Низкая (1–2)', "setActivity('low')") + pill(userActivity === 'med', 'Средняя (3–4)', "setActivity('med')") + pill(userActivity === 'high', 'Высокая (5+)', "setActivity('high')")) +
    tag('div', 'style="font-size:11px;color:#8e8e93;margin-top:5px;"', aDesc) +
    tag('div', 'class="card-title" style="margin:12px 0 6px 0;"', '4. Формат тренировок') +
    grid('1fr 1fr', pill(userStyle === 'group', 'Групповые DDX', "setStyle('group')") + pill(userStyle === 'gym', 'Тренажерный зал', "setStyle('gym')")),
    ' style="margin-top:12px;padding:12px;"'
  );

  const trend = box(tag('div', 'style="display:flex;align-items:center;gap:8px;margin-bottom:6px;"', tag('span', `style="width:10px;height:10px;border-radius:50%;background:${tCol};display:inline-block;"`) + tag('span', 'style="font-size:15px;font-weight:700;"', tTitle)) + tag('div', 'style="font-size:13px;color:#3a3a3c;line-height:1.45;"', tText));

  const macro = (lbl, val, sub, col) => tag('div', 'class="seg-item" style="text-align:center;"', tag('div', 'class="seg-name"', lbl) + tag('div', `class="seg-val" style="color:${col};"`, val) + tag('div', 'style="font-size:11px;color:#8e8e93;"', sub));
  const food = box(tag('div', 'class="card-title"', `Питание (база ${bmr} • расход ~${tdee} ккал)`) + tag('div', 'style="font-size:24px;font-weight:700;margin:4px 0 10px 0;"', `${kcal} ` + tag('span', 'style="font-size:14px;font-weight:500;color:#8e8e93;"', 'ккал / день')) + grid('1fr 1fr 1fr', macro('Белки', `${pG} г`, `${pKg} г/кг`, '#34c759') + macro('Жиры', `${fG} г`, `${fKg} г/кг`, '#ff9500') + macro('Углеводы', `${cG} г`, 'энергия', '#007aff')) + warn);

  const segBox = box(tag('div', 'class="card-title"', 'Акценты по сегментам') + tag('div', 'style="display:flex;flex-direction:column;gap:8px;margin-top:8px;font-size:13px;color:#3a3a3c;"', notes.map(n => tag('div', 'style="background:#f9f9fb;padding:10px;border-radius:10px;"', n)).join('')));
  const planBox = box(tag('div', 'class="card-title"', spTitle) + tag('div', 'style="display:flex;flex-direction:column;gap:8px;margin-top:8px;font-size:13px;color:#3a3a3c;"', spPlan.map(st => tag('div', 'style="padding-left:10px;border-left:3px solid #ff5500;"', st)).join('')) + tag('div', 'style="font-size:11px;color:#8e8e93;margin-top:10px;"', 'Информационный характер; при травмах или хронических заболеваниях проконсультируйся со специалистом.'));

  return cfg + trend + food + segBox + ddxHtml + planBox;
}
