'use strict';

const STORAGE_KEY = 'ga_arena_pwa_v1';

const STATUS_LABELS = {
  warehouse: 'На складе',
  issued: 'Выдано',
  repair: 'В ремонте',
  missing: 'Не возвращено'
};

const HALLS = {
  big: {
    name: 'Большой зал',
    capacity: 1639,
    schemes: {
      standard: {
        name: 'Партер и балкон',
        task: 'Подготовить большой зал: партер, балкон, служебные проходы. Проверить эвакуационные выходы и зоны безопасности.',
        zones: [
          { label: 'СЦЕНА', kind: 'stage' },
          { label: 'ПАРТЕР', kind: 'zone' },
          { label: 'БАЛКОН', kind: 'zone' }
        ]
      }
    }
  },
  small: {
    name: 'Малый зал-трансформер',
    capacity: 289,
    schemes: {
      amphitheater: {
        name: 'Амфитеатр',
        rows: 10,
        seatsPerRow: 20,
        total: 200,
        task: 'Собрать амфитеатр: 10 рядов по 20 мест. Оставить центральный и боковые проходы.'
      },
      parterre: {
        name: 'Партер',
        rows: 8,
        seatsPerRow: 24,
        total: 192,
        task: 'Собрать партер: 8 рядов по 24 места. Проверить проходы и зону сцены.'
      },
      musicHall: {
        name: 'Мюзик-холл',
        rows: 6,
        seatsPerRow: 18,
        total: 108,
        task: 'Собрать мюзик-холл: сцена-подиум, 6 рядов по 18 мест. Освободить боковые зоны.'
      }
    }
  }
};

let scannerStream = null;

function $(selector, root = document) {
  return root.querySelector(selector);
}

function $$(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  }[ch]));
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function addDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function seedState() {
  return {
    equipment: [
      { id: 'EQ-001', name: 'Прожектор LED 200 Вт', category: 'Свет', qr: 'GA-LIGHT-001', status: 'warehouse', eventId: null },
      { id: 'EQ-002', name: 'Радиомикрофон Shure', category: 'Звук', qr: 'GA-SOUND-001', status: 'warehouse', eventId: null },
      { id: 'EQ-003', name: 'Сценический комплекс 8x6', category: 'Сцена', qr: 'GA-STAGE-001', status: 'warehouse', eventId: null },
      { id: 'EQ-004', name: 'Комплект кресел 200 шт.', category: 'Мебель', qr: 'GA-CHAIR-200', status: 'warehouse', eventId: null },
      { id: 'EQ-005', name: 'Комплект света малого зала', category: 'Свет', qr: 'GA-LIGHT-SMALL', status: 'warehouse', eventId: null },
      { id: 'EQ-006', name: 'Проектор лазерный', category: 'Видео', qr: 'GA-VIDEO-001', status: 'warehouse', eventId: null },
      { id: 'EQ-007', name: 'Микшерный пульт 24 канала', category: 'Звук', qr: 'GA-SOUND-MIX', status: 'warehouse', eventId: null },
      { id: 'EQ-008', name: 'LED-экран 6x3', category: 'Видео', qr: 'GA-VIDEO-LED', status: 'warehouse', eventId: null },
      { id: 'EQ-009', name: 'Комплект мебели фойе', category: 'Мебель', qr: 'GA-FOYER-001', status: 'warehouse', eventId: null },
      { id: 'EQ-010', name: 'Комплект звука малого зала', category: 'Звук', qr: 'GA-SOUND-SMALL', status: 'warehouse', eventId: null }
    ],
    events: [
      {
        id: 'EV-001',
        title: 'Деловой форум «Юг»',
        start: addDays(3),
        end: addDays(4),
        hallId: 'small',
        seating: 'amphitheater',
        estimate: [],
        tasks: [],
        status: 'planning'
      }
    ],
    acts: []
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (error) {
    console.warn('Не удалось прочитать локальные данные.', error);
  }

  const seeded = seedState();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

const state = loadState();

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function getEvent(id) {
  return state.events.find((event) => event.id === id);
}

function getEquipment(id) {
  return state.equipment.find((equipment) => equipment.id === id);
}

function isAvailableForEvent(equipment, event) {
  if (!equipment || !event) return false;
  if (equipment.status === 'warehouse') return true;
  if (equipment.status === 'issued' && equipment.eventId === event.id) return true;
  return false;
}

function fillEventSelect(select, preferredId) {
  if (!select) return;
  const previous = preferredId || select.value;

  if (!state.events.length) {
    select.innerHTML = '<option value="">Нет мероприятий</option>';
    select.disabled = true;
    return;
  }

  select.disabled = false;
  select.innerHTML = state.events
    .slice()
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((event) => `<option value="${event.id}">${escapeHtml(event.title)} — ${formatDate(event.start)}</option>`)
    .join('');

  if (state.events.some((event) => event.id === previous)) {
    select.value = previous;
  }
}

function setMessage(selector, text, type = 'info') {
  const element = $(selector);
  if (!element) return;
  element.textContent = text;
  element.dataset.type = type;
}

function switchView(name) {
  $$('.view').forEach((view) => {
    view.classList.toggle('active', view.id === `view-${name}`);
  });

  $$('.tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.view === name);
  });

  if (name === 'halls') renderHalls();
}

function updateEventSeatingOptions() {
  const hallSelect = $('#event-hall');
  const seatingSelect = $('#event-seating');
  if (!hallSelect || !seatingSelect) return;

  const hall = HALLS[hallSelect.value];
  if (!hall) return;

  const previous = seatingSelect.value;
  seatingSelect.innerHTML = Object.entries(hall.schemes)
    .map(([id, scheme]) => `<option value="${id}">${escapeHtml(scheme.name)}</option>`)
    .join('');

  if (hall.schemes[previous]) {
    seatingSelect.value = previous;
  }
}

function updateSeatingOptions() {
  const hallSelect = $('#hall-select');
  const seatingSelect = $('#seating-select');
  if (!hallSelect || !seatingSelect) return;

  const hall = HALLS[hallSelect.value];
  if (!hall) return;

  const previous = seatingSelect.value;
  seatingSelect.innerHTML = Object.entries(hall.schemes)
    .map(([id, scheme]) => `<option value="${id}">${escapeHtml(scheme.name)}</option>`)
    .join('');

  if (hall.schemes[previous]) {
    seatingSelect.value = previous;
  }
}

function renderEvents() {
  const list = $('#events-list');
  if (!list) return;

  if (!state.events.length) {
    list.innerHTML = '<p class="empty">Мероприятия не созданы. Добавьте первое мероприятие.</p>';
    return;
  }

  list.innerHTML = state.events
    .slice()
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((event) => {
      const hall = HALLS[event.hallId];
      const scheme = hall?.schemes[event.seating];
      const estimateCount = event.estimate?.length || 0;
      const taskCount = event.tasks?.length || 0;

      return `
        <article class="card">
          <div class="card-head">
            <div>
              <h3>${escapeHtml(event.title)}</h3>
              <p class="meta">${formatDate(event.start)} — ${formatDate(event.end)}</p>
            </div>
            <span class="badge">Планирование</span>
          </div>

          <dl class="facts">
            <div>
              <dt>Зал</dt>
              <dd>${escapeHtml(hall?.name || 'Не указан')}</dd>
            </div>
            <div>
              <dt>Схема</dt>
              <dd>${escapeHtml(scheme?.name || 'Не указана')}</dd>
            </div>
            <div>
              <dt>Смета</dt>
              <dd>${estimateCount} поз.</dd>
            </div>
            <div>
              <dt>Задания</dt>
              <dd>${taskCount}</dd>
            </div>
          </dl>

          <div class="actions">
            <button class="btn btn-secondary" data-action="estimate-event" data-id="${event.id}" type="button">Перейти к смете</button>
            <button class="btn btn-secondary" data-action="hall-event" data-id="${event.id}" type="button">Схема зала</button>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderEstimate() {
  const eventSelect = $('#estimate-event');
  if (!eventSelect) return;

  fillEventSelect(eventSelect);
  const event = getEvent(eventSelect.value);
  const equipmentSelect = $('#estimate-equipment');
  const tbody = $('#estimate-table tbody');

  if (!event) {
    if (equipmentSelect) equipmentSelect.innerHTML = '';
    if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="empty">Нет доступных мероприятий.</td></tr>';
    return;
  }

  if (equipmentSelect) {
    equipmentSelect.innerHTML = state.equipment
      .map((equipment) => {
        const label = `${equipment.name} — ${equipment.qr} — ${STATUS_LABELS[equipment.status]}`;
        return `<option value="${equipment.id}">${escapeHtml(label)}</option>`;
      })
      .join('');
  }

  if (!tbody) return;

  if (!event.estimate.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty">Смета пуста.</td></tr>';
    return;
  }

  tbody.innerHTML = event.estimate
    .map((item) => {
      const equipment = getEquipment(item.equipmentId);
      if (!equipment) return '';
      const available = isAvailableForEvent(equipment, event);

      return `
        <tr>
          <td>${escapeHtml(equipment.name)}</td>
          <td>${escapeHtml(equipment.qr)}</td>
          <td>${escapeHtml(equipment.category)}</td>
          <td><span class="status status-${equipment.status}">${STATUS_LABELS[equipment.status]}</span></td>
          <td>${available ? 'Доступно' : 'Конфликт'}</td>
          <td>
            <button class="link danger" data-action="remove-estimate" data-event="${event.id}" data-equipment="${equipment.id}" type="button">Удалить</button>
          </td>
        </tr>
      `;
    })
    .join('');
}

function renderAlternatives(alternatives, event) {
  const container = $('#estimate-alternatives');
  if (!container) return;

  if (!alternatives.length) {
    container.innerHTML = '<p class="hint">Доступных альтернатив в этой категории нет.</p>';
    return;
  }

  container.innerHTML = `
    <h4>Доступные альтернативы</h4>
    ${alternatives
      .map((equipment) => `
        <button class="btn btn-secondary" data-action="add-alternative" data-event="${event.id}" data-equipment="${equipment.id}" type="button">
          ${escapeHtml(equipment.name)} (${escapeHtml(equipment.qr)})
        </button>
      `)
      .join('')}
  `;
}

function renderEquipment() {
  const filterSelect = $('#equipment-filter');
  const tbody = $('#equipment-table tbody');
  if (!tbody) return;

  fillEventSelect($('#issue-event'));

  const filter = filterSelect?.value || 'all';
  const items = state.equipment.filter((equipment) => filter === 'all' || equipment.status === filter);

  if (!items.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty">Оборудование не найдено.</td></tr>';
    return;
  }

  tbody.innerHTML = items
    .map((equipment) => {
      const event = equipment.eventId ? getEvent(equipment.eventId) : null;

      return `
        <tr>
          <td>
            <button class="link" data-action="fill-qr" data-qr="${escapeHtml(equipment.qr)}" type="button">
              ${escapeHtml(equipment.qr)}
            </button>
          </td>
          <td>${escapeHtml(equipment.name)}</td>
          <td>${escapeHtml(equipment.category)}</td>
          <td><span class="status status-${equipment.status}">${STATUS_LABELS[equipment.status]}</span></td>
          <td>${event ? escapeHtml(event.title) : '—'}</td>
        </tr>
      `;
    })
    .join('');
}

function renderHallScheme() {
  const hallSelect = $('#hall-select');
  const seatingSelect = $('#seating-select');
  const container = $('#hall-scheme');
  const taskText = $('#hall-task');
  if (!hallSelect || !seatingSelect || !container || !taskText) return;

  const hall = HALLS[hallSelect.value];
  const scheme = hall?.schemes[seatingSelect.value];
  if (!hall || !scheme) return;

  let html = '<div class="hall-stage">СЦЕНА</div>';

  if (scheme.zones) {
    scheme.zones
      .filter((zone) => zone.kind !== 'stage')
      .forEach((zone) => {
        html += `<div class="hall-zone">${escapeHtml(zone.label)}</div>`;
      });
  }

  if (scheme.rows) {
    for (let row = 1; row <= scheme.rows; row += 1) {
      html += '<div class="seat-row">';
      for (let seat = 1; seat <= scheme.seatsPerRow; seat += 1) {
        html += '<span class="seat"></span>';
      }
      html += '</div>';
    }
  }

  container.innerHTML = html;
  taskText.textContent = `${hall.name}. ${scheme.name}. ${scheme.task} Всего мест в схеме: ${scheme.total || hall.capacity}.`;
}

function renderHalls() {
  const hallSelect = $('#hall-select');
  if (!hallSelect) return;

  const previousHall = hallSelect.value || 'small';
  hallSelect.innerHTML = Object.entries(HALLS)
    .map(([id, hall]) => `<option value="${id}">${escapeHtml(hall.name)}</option>`)
    .join('');
  hallSelect.value = HALLS[previousHall] ? previousHall : 'small';

  updateSeatingOptions();
  fillEventSelect($('#hall-event-select'));
  renderHallScheme();
}

function renderActs() {
  const list = $('#acts-list');
  if (!list) return;

  fillEventSelect($('#act-event-select'));

  if (!state.acts.length) {
    list.innerHTML = '<p class="empty">Акты не сформированы.</p>';
    return;
  }

  list.innerHTML = state.acts
    .map((act) => {
      const event = getEvent(act.eventId);
      const created = new Date(act.createdAt).toLocaleString('ru-RU');

      return `
        <article class="card act-card">
          <div class="card-head">
            <div>
              <h3>${escapeHtml(act.type)}</h3>
              <p class="meta">${escapeHtml(event?.title || 'Мероприятие не найдено')} · ${escapeHtml(created)}</p>
            </div>
            <span class="badge">${escapeHtml(act.id)}</span>
          </div>
          <pre>${escapeHtml(act.text)}</pre>
        </article>
      `;
    })
    .join('');
}

function renderAll() {
  updateEventSeatingOptions();
  renderEvents();
  renderEstimate();
  renderEquipment();
  renderHalls();
  renderActs();
}

function createAct(eventId, type, text) {
  const act = {
    id: makeId('ACT'),
    eventId,
    type,
    text,
    createdAt: new Date().toISOString()
  };

  state.acts.unshift(act);
  saveState();
  return act;
}

function onEventSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const title = form.elements.title.value.trim();
  const start = form.elements.start.value;
  const end = form.elements.end.value;
  const hallId = form.elements.hallId.value;
  const seating = form.elements.seating.value;

  if (!title || !start || !end) {
    setMessage('#events-message', 'Заполните название и даты мероприятия.', 'error');
    return;
  }

  if (end < start) {
    setMessage('#events-message', 'Дата окончания не может быть раньше даты начала.', 'error');
    return;
  }

  state.events.push({
    id: makeId('EV'),
    title,
    start,
    end,
    hallId,
    seating,
    estimate: [],
    tasks: [],
    status: 'planning'
  });

  saveState();
  form.reset();
  updateEventSeatingOptions();
  renderAll();
  setMessage('#events-message', 'Мероприятие создано.', 'ok');
}

function onEventsListClick(event) {
  const button = event.target.closest('[data-action]');
  if (!button) return;

  const eventId = button.dataset.id;
  if (!eventId) return;

  if (button.dataset.action === 'estimate-event') {
    switchView('estimate');
    fillEventSelect($('#estimate-event'), eventId);
    renderEstimate();
  }

  if (button.dataset.action === 'hall-event') {
    switchView('halls');
    fillEventSelect($('#hall-event-select'), eventId);
    renderHalls();
  }
}

function onEstimateSubmit(event) {
  event.preventDefault();

  const eventId = $('#estimate-event').value;
  const eventItem = getEvent(eventId);
  const equipment = getEquipment($('#estimate-equipment').value);

  if (!eventItem || !equipment) {
    setMessage('#estimate-message', 'Выберите мероприятие и оборудование.', 'error');
    return;
  }

  if (!isAvailableForEvent(equipment, eventItem)) {
    const alternatives = state.equipment.filter((item) => {
      return (
        item.category === equipment.category &&
        item.status === 'warehouse' &&
        item.id !== equipment.id &&
        !eventItem.estimate.some((estimateItem) => estimateItem.equipmentId === item.id)
      );
    });

    renderAlternatives(alternatives, eventItem);
    setMessage(
      '#estimate-message',
      `Позиция «${equipment.name}» недоступна: ${STATUS_LABELS[equipment.status]}.`,
      'error'
    );
    return;
  }

  if (eventItem.estimate.some((item) => item.equipmentId === equipment.id)) {
    setMessage('#estimate-message', 'Эта позиция уже добавлена в смету.', 'warn');
    return;
  }

  eventItem.estimate.push({ equipmentId: equipment.id, qty: 1 });
  saveState();
  renderAll();
  setMessage('#estimate-message', 'Позиция добавлена в смету.', 'ok');
}

function onAlternativeClick(event) {
  const button = event.target.closest('[data-action="add-alternative"]');
  if (!button) return;

  const eventItem = getEvent(button.dataset.event);
  const equipment = getEquipment(button.dataset.equipment);
  if (!eventItem || !equipment) return;

  if (!isAvailableForEvent(equipment, eventItem)) {
    setMessage('#estimate-message', 'Альтернатива уже недоступна.', 'error');
    return;
  }

  if (!eventItem.estimate.some((item) => item.equipmentId === equipment.id)) {
    eventItem.estimate.push({ equipmentId: equipment.id, qty: 1 });
  }

  saveState();
  renderAll();
  setMessage('#estimate-message', 'Альтернатива добавлена в смету.', 'ok');
}

function onEstimateTableClick(event) {
  const button = event.target.closest('[data-action="remove-estimate"]');
  if (!button) return;

  const eventItem = getEvent(button.dataset.event);
  if (!eventItem) return;

  eventItem.estimate = eventItem.estimate.filter(
    (item) => item.equipmentId !== button.dataset.equipment
  );

  saveState();
  renderAll();
  setMessage('#estimate-message', 'Позиция удалена из сметы.', 'ok');
}

function findEquipmentByQr(qr) {
  const normalized = String(qr || '').trim().toLowerCase();
  if (!normalized) return null;
  return state.equipment.find((equipment) => equipment.qr.toLowerCase() === normalized) || null;
}

function onIssueByQr() {
  const qr = $('#qr-input').value;
  const eventId = $('#issue-event').value;
  const equipment = findEquipmentByQr(qr);

  if (!equipment) {
    setMessage('#equipment-message', 'Оборудование с таким QR не найдено.', 'error');
    return;
  }

  if (!eventId) {
    setMessage('#equipment-message', 'Выберите мероприятие для выдачи.', 'error');
    return;
  }

  if (equipment.status !== 'warehouse') {
    setMessage(
      '#equipment-message',
      `Выдача невозможна: текущий статус — ${STATUS_LABELS[equipment.status]}.`,
      'error'
    );
    return;
  }

  equipment.status = 'issued';
  equipment.eventId = eventId;
  equipment.issuedAt = new Date().toISOString();
  equipment.returnedAt = null;

  saveState();
  renderAll();
  setMessage('#equipment-message', `Выдано: ${equipment.name}.`, 'ok');
}

function onReturnByQr() {
  const equipment = findEquipmentByQr($('#qr-input').value);
  if (!equipment) {
    setMessage('#equipment-message', 'Оборудование с таким QR не найдено.', 'error');
    return;
  }

  if (equipment.status !== 'issued') {
    setMessage(
      '#equipment-message',
      `Возврат невозможен: текущий статус — ${STATUS_LABELS[equipment.status]}.`,
      'error'
    );
    return;
  }

  const damaged = $('#return-damaged').checked;
  const eventId = equipment.eventId;

  equipment.returnedAt = new Date().toISOString();

  if (damaged) {
    equipment.status = 'repair';

    if (eventId) {
      createAct(
        eventId,
        'Повреждение при возврате',
        `При возврате оборудования «${equipment.name}» (${equipment.qr}) зафиксировано повреждение. Требуется ремонт или списание.`
      );
    }
  } else {
    equipment.status = 'warehouse';
    equipment.eventId = null;
  }

  saveState();
  renderAll();
  setMessage(
    '#equipment-message',
    damaged ? 'Возврат с повреждением. Акт сформирован.' : 'Оборудование возвращено на склад.',
    damaged ? 'warn' : 'ok'
  );
}

function onMarkRepair() {
  const equipment = findEquipmentByQr($('#qr-input').value);
  if (!equipment) {
    setMessage('#equipment-message', 'Оборудование с таким QR не найдено.', 'error');
    return;
  }

  const eventId = equipment.eventId;
  equipment.status = 'repair';

  if (eventId) {
    createAct(
      eventId,
      'Передача в ремонт',
      `Оборудование «${equipment.name}» (${equipment.qr}) переведено в ремонт по мероприятию.`
    );
  }

  saveState();
  renderAll();
  setMessage('#equipment-message', 'Оборудование переведено в ремонт.', 'warn');
}

function onMarkMissing() {
  const equipment = findEquipmentByQr($('#qr-input').value);
  if (!equipment) {
    setMessage('#equipment-message', 'Оборудование с таким QR не найдено.', 'error');
    return;
  }

  const eventId = equipment.eventId;
  equipment.status = 'missing';

  if (eventId) {
    createAct(
      eventId,
      'Невозврат оборудования',
      `Оборудование «${equipment.name}» (${equipment.qr}) не возвращено после мероприятия.`
    );
  }

  saveState();
  renderAll();
  setMessage('#equipment-message', 'Зафиксирован невозврат оборудования.', 'error');
}

function onEquipmentTableClick(event) {
  const button = event.target.closest('[data-action="fill-qr"]');
  if (!button) return;

  $('#qr-input').value = button.dataset.qr;
  setMessage('#equipment-message', 'QR подставлен в поле операции.', 'info');
}

function onGenerateHallTask() {
  const hall = HALLS[$('#hall-select').value];
  const scheme = hall?.schemes[$('#seating-select').value];
  if (!hall || !scheme) return;

  const eventItem = getEvent($('#hall-event-select').value);
  const task = `${hall.name}. ${scheme.name}. ${scheme.task} Всего мест: ${scheme.total || hall.capacity}.`;

  if (eventItem) {
    eventItem.tasks = eventItem.tasks || [];
    eventItem.tasks.push({
      id: makeId('TASK'),
      text: task,
      createdAt: new Date().toISOString()
    });

    saveState();
    renderEvents();
    setMessage('#hall-message', 'Задание прикреплено к мероприятию.', 'ok');
  } else {
    setMessage('#hall-message', 'Задание сформировано. Мероприятие не выбрано.', 'warn');
  }

  $('#hall-task').textContent = task;
}

function onReconcile() {
  const eventId = $('#act-event-select').value;
  const eventItem = getEvent(eventId);

  if (!eventItem) {
    setMessage('#acts-message', 'Выберите мероприятие.', 'error');
    return;
  }

  const linked = state.equipment.filter((equipment) => equipment.eventId === eventId);
  const notReturned = linked.filter((equipment) => equipment.status === 'issued');
  const damaged = linked.filter((equipment) => equipment.status === 'repair');
  const missing = linked.filter((equipment) => equipment.status === 'missing');

  const lines = [];

  if (notReturned.length) {
    lines.push(`Не возвращено: ${notReturned.map((equipment) => `${equipment.name} (${equipment.qr})`).join('; ')}.`);
  }

  if (damaged.length) {
    lines.push(`В ремонте после мероприятия: ${damaged.map((equipment) => `${equipment.name} (${equipment.qr})`).join('; ')}.`);
  }

  if (missing.length) {
    lines.push(`Отмечено как невозвращённое: ${missing.map((equipment) => `${equipment.name} (${equipment.qr})`).join('; ')}.`);
  }

  if (!lines.length) {
    lines.push('Расхождений не выявлено.');
  }

  const act = createAct(eventId, 'Сверка возврата', lines.join('\n'));
  renderActs();
  setMessage('#acts-message', `Акт ${act.id} сформирован.`, 'ok');
}

async function startQrScanner() {
  const video = $('#qr-video');

  if (!('BarcodeDetector' in window)) {
    setMessage(
      '#equipment-message',
      'Сканирование QR камерой не поддерживается браузером. Введите код вручную.',
      'warn'
    );
    return;
  }

  if (scannerStream) {
    stopQrScanner();
    return;
  }

  try {
    scannerStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' }
    });

    video.srcObject = scannerStream;
    video.hidden = false;
    await video.play();

    const detector = new BarcodeDetector({ formats: ['qr_code'] });

    const scan = async () => {
      if (!scannerStream) return;

      const codes = await detector.detect(video);

      if (codes.length) {
        $('#qr-input').value = codes[0].rawValue;
        stopQrScanner();
        setMessage('#equipment-message', 'QR считан. Проверьте код и выполните операцию.', 'ok');
        return;
      }

      requestAnimationFrame(scan);
    };

    requestAnimationFrame(scan);
  } catch (error) {
    stopQrScanner();
    setMessage('#equipment-message', 'Не удалось получить доступ к камере.', 'error');
  }
}

function stopQrScanner() {
  if (scannerStream) {
    scannerStream.getTracks().forEach((track) => track.stop());
    scannerStream = null;
  }

  const video = $('#qr-video');
  if (video) {
    video.hidden = true;
    video.srcObject = null;
  }
}

function init() {
  updateEventSeatingOptions();
  renderAll();

  $$('.tab').forEach((tab) => {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  });

  $('#event-hall').addEventListener('change', updateEventSeatingOptions);
  $('#event-form').addEventListener('submit', onEventSubmit);
  $('#events-list').addEventListener('click', onEventsListClick);

  $('#estimate-event').addEventListener('change', () => {
    renderEstimate();
    setMessage('#estimate-message', '');
  });
  $('#estimate-form').addEventListener('submit', onEstimateSubmit);
  $('#estimate-alternatives').addEventListener('click', onAlternativeClick);
  $('#estimate-table').addEventListener('click', onEstimateTableClick);

  $('#equipment-filter').addEventListener('change', renderEquipment);
  $('#issue-by-qr').addEventListener('click', onIssueByQr);
  $('#return-by-qr').addEventListener('click', onReturnByQr);
  $('#mark-repair').addEventListener('click', onMarkRepair);
  $('#mark-missing').addEventListener('click', onMarkMissing);
  $('#equipment-table').addEventListener('click', onEquipmentTableClick);
  $('#scan-qr').addEventListener('click', startQrScanner);

  $('#hall-select').addEventListener('change', () => {
    updateSeatingOptions();
    renderHallScheme();
  });
  $('#seating-select').addEventListener('change', renderHallScheme);
  $('#generate-hall-task').addEventListener('click', onGenerateHallTask);
  $('#reconcile-btn').addEventListener('click', onReconcile);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch((error) => {
        console.warn('Service worker не зарегистрирован.', error);
      });
    });
  }
}

document.addEventListener('DOMContentLoaded', init);