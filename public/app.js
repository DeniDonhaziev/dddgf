const apiBase = '';

function $(selector, root = document) {
  return root.querySelector(selector);
}

function $all(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

async function safeFetch(url, options = {}) {
  try {
    const res = await fetch(url, {
      headers: {
        'Content-Type': 'application/json',
      },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Ошибка ${res.status}`);
    }
    return data;
  } catch (err) {
    console.error('API error:', err);
    throw err;
  }
}

// --- Табы ---
function setupTabs() {
  const tabButtons = $all('.nav-tab-button');
  const sections = $all('.tab-section');

  function activateTab(tabId) {
    sections.forEach((section) => {
      const match = section.id === `tab-${tabId}` || section.id === tabId;
      section.classList.toggle('hidden', !match);
    });

    tabButtons.forEach((btn) => {
      const isActive = btn.dataset.tab === tabId;
      btn.classList.toggle('nav-tab-button--active', isActive);
      btn.classList.toggle('active-state', isActive);
      if (btn.classList.contains('bottom-nav-button')) {
        btn.classList.toggle('bottom-nav-button-active', isActive);
      }
    });
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activateTab(btn.dataset.tab);
    });
  });

  // Быстрые действия
  $all('[data-tab-trigger]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = el.getAttribute('data-tab-trigger');
      const corresponding = tabButtons.find((b) => b.dataset.tab === target);
      if (corresponding) {
        corresponding.click();
      } else {
        activateTab(target);
      }
    });
  });

  activateTab('apartment');
}

// --- Загрузка данных о комплексе ---
async function loadComplexInfo() {
  try {
    const data = await safeFetch(`${apiBase}/api/complex`);

    $('#complex-name').textContent = data.name || 'Жилой комплекс';
    $('#complex-description').textContent =
      data.description || 'Описание комплекса будет добавлено позднее.';
    $('#complex-address').textContent = data.address || '—';

    if (data.managementCompany) {
      $('#mc-name').textContent = data.managementCompany.name || '—';
      $('#mc-phone').textContent = data.managementCompany.phone || '—';
      $('#mc-email').textContent = data.managementCompany.email || '—';
    }

    const amenitiesEl = $('#complex-amenities');
    amenitiesEl.innerHTML = '';
    (data.amenities || []).forEach((item) => {
      const li = document.createElement('li');
      li.className =
        'flex items-start gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2';
      li.innerHTML = `
        <span class="mt-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0"></span>
        <span class="text-slate-700 text-sm">${item}</span>
      `;
      amenitiesEl.appendChild(li);
    });

    // Если в локальном списке домов ещё ничего нет — создаём дом
    // на основе данных, пришедших с сервера, чтобы он появился
    // в разделе «Мои дома» и на карте.
    if (!complexes.length && (data?.address || data?.name)) {
      const defaultComplex = {
        id: Date.now(),
        name: data.name || 'Мой дом',
        address: data.address || '',
        description: data.description || '',
        location: data.location || null,
      };
      complexes.push(defaultComplex);
      activeComplexId = defaultComplex.id;
      if (typeof saveComplexesToStorage === 'function') {
        saveComplexesToStorage();
      }
      if (typeof renderComplexes === 'function') {
        renderComplexes();
      }
      if (typeof updateMapForActiveComplex === 'function') {
        updateMapForActiveComplex();
      }
    }
  } catch (err) {
    $('#complex-description').textContent =
      'Не удалось загрузить информацию о комплексе. Проверьте, что сервер запущен.';
  }
}

// --- Дома и геолокация ---
const COMPLEXES_STORAGE_KEY = 'jk_platform_complexes';

let complexes = [];
let activeComplexId = null;
let mapInstance = null;
let mapMarker = null;
let userMarker = null;

function loadComplexesFromStorage() {
  try {
    const raw = localStorage.getItem(COMPLEXES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn('Cannot read complexes from storage', e);
    return [];
  }
}

function saveComplexesToStorage() {
  try {
    localStorage.setItem(COMPLEXES_STORAGE_KEY, JSON.stringify(complexes));
  } catch (e) {
    console.warn('Cannot save complexes to storage', e);
  }
}

function initMap() {
  const mapEl = $('#complex-map');
  if (!mapEl || typeof L === 'undefined') return;

  mapInstance = L.map(mapEl, {
    zoomControl: true,
    attributionControl: false,
  }).setView([55.751244, 37.618423], 14);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
  }).addTo(mapInstance);
}

function updateMapForActiveComplex() {
  if (!mapInstance || !complexes.length) return;

  const current =
    complexes.find((c) => c.id === activeComplexId) || complexes[0];
  if (!current || !current.location) return;

  const { lat, lng } = current.location;
  if (typeof lat !== 'number' || typeof lng !== 'number') return;

  const coords = [lat, lng];

  mapInstance.setView(coords, 16);

  if (mapMarker) {
    mapMarker.remove();
  }

  mapMarker = L.marker(coords).addTo(mapInstance);
  const popupText = current.name
    ? `${current.name}<br/><span style="font-size:11px;color:#94a3b8">${current.address || ''
      }</span>`
    : current.address || 'Мой дом';
  mapMarker.bindPopup(popupText);
}

function locateUserAndShow() {
  const statusEl = $('#complex-add-status');
  if (!navigator.geolocation) {
    if (statusEl) {
      statusEl.textContent = 'Геолокация не поддерживается в этом браузере.';
      statusEl.classList.remove('text-emerald-300');
      statusEl.classList.add('text-red-300');
    }
    return;
  }

  if (statusEl) {
    statusEl.textContent = 'Определяем местоположение…';
    statusEl.classList.remove('text-red-300', 'text-emerald-300');
    statusEl.classList.add('text-slate-400');
  }

  navigator.geolocation.getCurrentPosition(
    (position) => {
      const { latitude, longitude } = position.coords;
      const coords = [latitude, longitude];

      if (mapInstance) {
        mapInstance.setView(coords, 16);

        if (userMarker) {
          userMarker.remove();
        }

        userMarker = L.circleMarker(coords, {
          radius: 7,
          color: '#38bdf8',
          weight: 2,
          fillColor: '#0ea5e9',
          fillOpacity: 0.6,
        }).addTo(mapInstance);

        userMarker.bindPopup(
          '<span style="font-size:11px;">Моё текущее местоположение</span>'
        );
      }

      const latInput = $('#complex-add-lat');
      const lngInput = $('#complex-add-lng');
      if (latInput && lngInput) {
        latInput.value = latitude.toFixed(6);
        lngInput.value = longitude.toFixed(6);
      }

      if (statusEl) {
        statusEl.textContent =
          'Текущее местоположение определено. Координаты подставлены в форму.';
        statusEl.classList.remove('text-slate-400', 'text-red-300');
        statusEl.classList.add('text-emerald-300');
      }
    },
    (error) => {
      console.error('Geolocation error:', error);
      let message =
        'Не удалось определить местоположение. Разрешите доступ к геолокации в браузере.';
      if (error.code === error.PERMISSION_DENIED) {
        message = 'Доступ к геолокации запрещён. Разрешите его в настройках.';
      }
      if (statusEl) {
        statusEl.textContent = message;
        statusEl.classList.remove('text-slate-400', 'text-emerald-300');
        statusEl.classList.add('text-red-300');
      }
    },
    {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 30000,
    }
  );
}

function setActiveComplex(id) {
  activeComplexId = id;
  renderComplexes();
  updateMapForActiveComplex();
}

function renderComplexes() {
  const listEl = $('#complexes-list');
  if (!listEl) return;

  listEl.innerHTML = '';

  if (!complexes.length) {
    listEl.innerHTML =
      '<p class="text-xs text-slate-500">Дома пока не добавлены. Добавьте первый дом справа.</p>';
    return;
  }

  complexes.forEach((c) => {
    const isActive = c.id === activeComplexId;
    const item = document.createElement('button');
    item.type = 'button';
    item.className = [
      'w-full text-left rounded-xl px-3 py-2.5 transition border flex flex-col gap-1',
      isActive
        ? 'border-blue-400 bg-blue-50/80 shadow-sm'
        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
    ].join(' ');

    item.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="inline-flex h-1.5 w-1.5 rounded-full ${isActive ? 'bg-blue-500' : 'bg-slate-400'}"></span>
          <span class="text-sm font-medium text-slate-900">${c.name || 'Дом без названия'}</span>
        </div>
        ${isActive
        ? '<span class="text-[10px] rounded-full bg-blue-100 px-2 py-0.5 text-blue-700 font-medium">текущий</span>'
        : '<span class="text-[10px] text-slate-500">сделать текущим</span>'
      }
      </div>
      <p class="text-xs text-slate-500 line-clamp-2 mt-0.5">${c.address || 'Адрес не указан'}</p>
    `;

    item.addEventListener('click', () => {
      setActiveComplex(c.id);
    });

    listEl.appendChild(item);
  });
}

function setupComplexForm() {
  const form = $('#complex-add-form');
  if (!form) return;

  const statusEl = $('#complex-add-status');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const name = $('#complex-add-name').value.trim();
    const address = $('#complex-add-address').value.trim();
    const latRaw = $('#complex-add-lat').value.trim();
    const lngRaw = $('#complex-add-lng').value.trim();
    const description = $('#complex-add-description').value.trim();

    const lat = Number(latRaw);
    const lng = Number(lngRaw);

    if (!name || !address || Number.isNaN(lat) || Number.isNaN(lng)) {
      statusEl.textContent =
        'Проверьте, что указаны название, адрес и корректные координаты.';
      statusEl.classList.remove('text-emerald-300');
      statusEl.classList.add('text-red-300');
      return;
    }

    statusEl.textContent = 'Сохраняем дом…';
    statusEl.classList.remove('text-red-300', 'text-emerald-300');
    statusEl.classList.add('text-slate-400');

    // Сохраняем дом на стороне браузера (localStorage),
    // без обращения к серверу — так исключаем ошибки 405.
    const newComplex = {
      id: Date.now(),
      name,
      address,
      description,
      location: { lat, lng },
    };

    complexes.push(newComplex);
    activeComplexId = newComplex.id;
    saveComplexesToStorage();
    renderComplexes();
    updateMapForActiveComplex();

    form.reset();
    statusEl.textContent = 'Дом добавлен и выбран текущим.';
    statusEl.classList.remove('text-slate-400');
    statusEl.classList.add('text-emerald-300');
  });

  const locateBtn = $('#locate-me');
  if (locateBtn) {
    locateBtn.addEventListener('click', (e) => {
      e.preventDefault();
      locateUserAndShow();
    });
  }
}

// --- Коммерция ---
let businessesCache = [];

function renderBusinesses() {
  const container = $('#businesses-list');
  container.innerHTML = '';

  if (!businessesCache.length) {
    container.innerHTML =
      '<p class="text-sm text-slate-400 col-span-full">Коммерческие помещения пока не добавлены.</p>';
    return;
  }

  businessesCache.forEach((b) => {
    const card = document.createElement('article');
    card.className = 'smart-card flex flex-col';

    const floorLabel =
      b.floor === 1 ? '1 этаж' : b.floor === 2 ? '2 этаж' : `${b.floor} этаж`;

    card.innerHTML = `
      <div class="flex items-start justify-between gap-3 mb-2">
        <div class="min-w-0">
          <h3 class="card-title">${b.name}</h3>
          <p class="card-subtitle">${b.type || ''}</p>
        </div>
        <span class="badge-floor border border-slate-200 bg-slate-100 text-slate-600 shrink-0">${floorLabel}</span>
      </div>
      <p class="text-sm text-slate-600 mb-3 line-clamp-3">${b.description || ''}</p>
      <dl class="space-y-1.5 text-xs text-slate-500 mb-4">
        <div class="flex justify-between gap-2"><dt>Телефон</dt><dd class="text-slate-900 font-medium">${b.phone || '—'}</dd></div>
        <div class="flex justify-between gap-2"><dt>Email</dt><dd class="text-slate-900 break-all font-medium">${b.email || '—'}</dd></div>
        <div class="flex justify-between gap-2"><dt>Режим работы</dt><dd class="text-slate-900 font-medium">${b.workHours || '—'}</dd></div>
      </dl>
      <div class="mt-auto pt-1">
        <button data-business-id="${b.id}" class="business-contact btn btn-primary w-full text-sm py-2">
          Написать сообщение
        </button>
      </div>
    `;

    container.appendChild(card);
  });

  $all('.business-contact', container).forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-business-id'));
      const business = businessesCache.find((b) => b.id === id);
      if (business) openBusinessModal(business);
    });
  });
}

async function loadBusinesses() {
  try {
    const data = await safeFetch(`${apiBase}/api/businesses`);
    businessesCache = data;
    renderBusinesses();
  } catch (err) {
    const container = $('#businesses-list');
    container.innerHTML =
      '<p class="text-sm text-red-600 col-span-full">Не удалось загрузить коммерческие объекты. Убедитесь, что сервер запущен.</p>';
  }
}

// --- Модальное окно коммерции ---
let currentBusinessId = null;

function openBusinessModal(business) {
  currentBusinessId = business.id;
  $('#business-modal-name').textContent = business.name;
  $('#business-modal-type').textContent = `${business.type || ''} · ${
    business.workHours || ''
  }`;
  $('#business-residentName').value = '';
  $('#business-apartment').value = '';
  $('#business-phone').value = '';
  $('#business-message').value = '';
  $('#business-status').textContent = '';
  $('#business-modal').classList.remove('hidden');
}

function closeBusinessModal() {
  $('#business-modal').classList.add('hidden');
  currentBusinessId = null;
}

function setupBusinessModal() {
  $('#business-modal-close').addEventListener('click', closeBusinessModal);
  $('#business-modal').addEventListener('click', (e) => {
    if (e.target.id === 'business-modal') {
      closeBusinessModal();
    }
  });

  $('#business-contact-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentBusinessId) return;

    const statusEl = $('#business-status');
    statusEl.textContent = 'Отправляем обращение…';

    const payload = {
      residentName: $('#business-residentName').value.trim(),
      apartment: $('#business-apartment').value.trim(),
      phone: $('#business-phone').value.trim() || undefined,
      message: $('#business-message').value.trim(),
    };

    try {
      const data = await safeFetch(
        `${apiBase}/api/businesses/${currentBusinessId}/contact`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      statusEl.textContent = data.message || 'Сообщение успешно отправлено.';
      statusEl.classList.remove('text-slate-400');
      statusEl.classList.add('text-emerald-300');
      setTimeout(closeBusinessModal, 1600);
    } catch (err) {
      statusEl.textContent = err.message || 'Не удалось отправить сообщение.';
      statusEl.classList.remove('text-slate-400');
      statusEl.classList.add('text-red-300');
    }
  });
}

// --- Заявка на ремонт ---
async function setupRepairForm() {
  const form = $('#repair-form');
  const statusEl = $('#repair-status');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    statusEl.textContent = 'Отправляем заявку…';
    statusEl.classList.remove('text-red-300', 'text-emerald-300');
    statusEl.classList.add('text-slate-400');

    const payload = {
      residentName: $('#repair-residentName').value.trim(),
      apartment: $('#repair-apartment').value.trim(),
      phone: $('#repair-phone').value.trim() || undefined,
      email: $('#repair-email').value.trim() || undefined,
      workType: $('#repair-workType').value,
      description: $('#repair-description').value.trim(),
      preferredDates: $('#repair-preferredDates').value.trim() || undefined,
    };

    try {
      const data = await safeFetch(`${apiBase}/api/repair-requests`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      statusEl.textContent =
        data.message ||
        'Заявка создана и отправлена в управляющую компанию.';
      statusEl.classList.remove('text-slate-400');
      statusEl.classList.add('text-emerald-300');
      form.reset();
      await loadRepairRequests(); // обновить список заявок
    } catch (err) {
      statusEl.textContent =
        err.message || 'Не удалось отправить заявку. Попробуйте позже.';
      statusEl.classList.remove('text-slate-400');
      statusEl.classList.add('text-red-600');
    }
  });
}

// --- Список заявок ---
async function loadRepairRequests() {
  const emptyEl = $('#requests-empty');
  const itemsEl = $('#requests-items');
  itemsEl.innerHTML = '';

  try {
    const data = await safeFetch(`${apiBase}/api/repair-requests`);

    if (!data.length) {
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');

    data.forEach((req) => {
      const item = document.createElement('article');
      item.className =
        'rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm';

      const status = (req.status || '').toLowerCase();
      let statusClass = 'status-pill status-pill--pending';
      let statusLabel = req.status || 'На рассмотрении';
      if (status.includes('соглас')) {
        statusClass = 'status-pill status-pill--approved';
      } else if (status.includes('отказ')) {
        statusClass = 'status-pill status-pill--rejected';
      }

      const createdAt = req.createdAt
        ? new Date(req.createdAt).toLocaleString('ru-RU', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : '—';

      item.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
          <div class="flex items-center gap-2 text-xs text-slate-500">
            <span class="text-slate-900 font-medium">Заявка №${req.id}</span>
            <span class="h-1 w-1 rounded-full bg-slate-300"></span>
            <span>${createdAt}</span>
          </div>
          <span class="${statusClass}">${statusLabel}</span>
        </div>
        <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
          <span class="text-slate-700 font-medium">${req.residentName || 'Житель'}</span>
          <span class="h-1 w-1 rounded-full bg-slate-300"></span>
          <span>${req.apartment || 'Квартира не указана'}</span>
          ${req.workType ? `<span class="h-1 w-1 rounded-full bg-slate-300"></span><span>${req.workType}</span>` : ''}
        </div>
        <p class="text-xs text-slate-600 mb-1.5 line-clamp-3">${req.description || ''}</p>
        ${req.preferredDates ? `<p class="text-[11px] text-slate-500"><span class="text-slate-400">Желаемые сроки:</span> ${req.preferredDates}</p>` : ''}
      `;

      itemsEl.appendChild(item);
    });
  } catch (err) {
    emptyEl.classList.remove('hidden');
    emptyEl.textContent =
      'Не удалось загрузить список заявок. Убедитесь, что сервер запущен.';
  }
}

// --- Умный дом: слайдер температуры ---
function setupSmartHome() {
  const tempSlider = document.getElementById('apartment-temp-slider');
  const tempDisplay = document.getElementById('apartment-temp');
  if (tempSlider && tempDisplay) {
    tempSlider.addEventListener('input', () => {
      tempDisplay.textContent = tempSlider.value + ' °C';
    });
  }
}

// --- Консьерж: модальное окно ---
function setupConciergeModal() {
  const modal = $('#concierge-modal');
  const openBtn = $('#open-concierge');
  const closeBtn = $('#concierge-modal-close');
  const form = $('#concierge-form');
  const statusEl = $('#concierge-status');

  if (openBtn) openBtn.addEventListener('click', () => { modal.classList.remove('hidden'); modal.classList.add('flex'); });
  if (closeBtn) closeBtn.addEventListener('click', () => { modal.classList.add('hidden'); modal.classList.remove('flex'); });
  if (modal) modal.addEventListener('click', (e) => { if (e.target === modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); } });

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const topic = $('#concierge-topic').value;
      const message = $('#concierge-message').value.trim();
      if (!message) return;
      statusEl.textContent = 'Отправляем запрос…';
      try {
        const data = await safeFetch(`${apiBase}/api/concierge`, {
          method: 'POST',
          body: JSON.stringify({ topic, message }),
        });
        statusEl.textContent = data.message || 'Запрос отправлен консьержу.';
        statusEl.classList.add('text-emerald-600');
        form.reset();
        setTimeout(() => { modal.classList.add('hidden'); modal.classList.remove('flex'); statusEl.textContent = ''; }, 1500);
      } catch (err) {
        statusEl.textContent = err.message || 'Ошибка отправки.';
        statusEl.classList.add('text-red-600');
      }
    });
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  setupTabs();
  setupSmartHome();
  setupConciergeModal();
  setupBusinessModal();
  setupRepairForm();

  // Инициализируем список домов из localStorage до работы с картой
  complexes = loadComplexesFromStorage();
  if (complexes.length) {
    activeComplexId = complexes[0].id;
    renderComplexes();
  } else {
    renderComplexes();
  }

  setupComplexForm();
  initMap();

  await Promise.allSettled([
    loadComplexInfo(),
    loadBusinesses(),
    loadRepairRequests(),
  ]);
});

