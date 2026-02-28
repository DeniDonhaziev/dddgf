const express = require('express');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Статические файлы (frontend)
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

// --- Демонстрационные данные ---

let complexes = [
  {
    id: 1,
    name: 'ЖК «Ваш Дом»',
    address: 'г. Примерск, ул. Центральная, 10',
    description:
      'Современный жилой комплекс с развитой инфраструктурой, закрытой территорией и собственным торговым пространством.',
    amenities: [
      'Подземный паркинг',
      'Детские и спортивные площадки',
      'Охрана и видеонаблюдение 24/7',
      'Колясочные и кладовые помещения',
    ],
    managementCompany: {
      name: 'ООО «УК Ваш Дом»',
      phone: '+7 (999) 123-45-67',
      email: 'uk@example.com',
      workHours: 'Пн–Пт, 9:00–18:00',
    },
    // Примерные координаты (можно заменить на реальные)
    location: {
      lat: 55.751244,
      lng: 37.618423,
    },
  },
];

let complexIdCounter = complexes.length + 1;

let businesses = [
  {
    id: 1,
    name: 'Кофейня «Утро»',
    floor: 1,
    type: 'Кафе',
    description: 'Спешиалти-кофе, десерты, завтраки целый день.',
    phone: '+7 (999) 111-22-33',
    email: 'coffee@example.com',
    workHours: 'Ежедневно, 8:00–22:00',
  },
  {
    id: 2,
    name: 'Ресторан «Семейный»',
    floor: 2,
    type: 'Ресторан',
    description: 'Домашняя кухня, детское меню, банкеты.',
    phone: '+7 (999) 222-33-44',
    email: 'family@example.com',
    workHours: 'Ежедневно, 12:00–23:00',
  },
  {
    id: 3,
    name: 'Сервисный центр «Мастер+»',
    floor: 1,
    type: 'Услуги',
    description: 'Мелкий бытовой ремонт, установка техники, сантехника.',
    phone: '+7 (999) 333-44-55',
    email: 'service@example.com',
    workHours: 'Пн–Сб, 10:00–20:00',
  },
];

let repairRequests = [];
let repairRequestIdCounter = 1;

// --- API маршруты ---

// Информация об основном жилом комплексе
app.get('/api/complex', (req, res) => {
  const primaryComplex = complexes[0] || null;
  res.json(primaryComplex);
});

// Список всех домов / корпусов
app.get('/api/complexes', (req, res) => {
  res.json(complexes);
});

// Добавление нового дома с координатами
app.post('/api/complexes', (req, res) => {
  const { name, address, description, lat, lng } = req.body || {};

  if (!name || !address || typeof lat === 'undefined' || typeof lng === 'undefined') {
    return res.status(400).json({
      error: 'Поля название, адрес, широта и долгота обязательны',
    });
  }

  const numericLat = Number(lat);
  const numericLng = Number(lng);

  if (Number.isNaN(numericLat) || Number.isNaN(numericLng)) {
    return res.status(400).json({
      error: 'Широта и долгота должны быть числами',
    });
  }

  const newComplex = {
    id: complexIdCounter++,
    name,
    address,
    description: description || '',
    amenities: [],
    managementCompany: null,
    location: {
      lat: numericLat,
      lng: numericLng,
    },
  };

  complexes.push(newComplex);

  console.log('Добавлен новый дом/корпус:', newComplex);

  res.status(201).json(newComplex);
});

// Коммерческие помещения
app.get('/api/businesses', (req, res) => {
  res.json(businesses);
});

// Отправка сообщения / заявки в коммерческое помещение
app.post('/api/businesses/:id/contact', (req, res) => {
  const businessId = Number(req.params.id);
  const { residentName, apartment, message, phone } = req.body || {};

  const business = businesses.find((b) => b.id === businessId);
  if (!business) {
    return res.status(404).json({ error: 'Коммерческий объект не найден' });
  }

  if (!residentName || !apartment || !message) {
    return res
      .status(400)
      .json({ error: 'Поля ФИО, квартира и сообщение обязательны' });
  }

  // В реальной системе тут была бы отправка email / сохранение в БД / уведомления.
  console.log('Новый запрос в коммерческий объект:', {
    businessId,
    businessName: business.name,
    residentName,
    apartment,
    message,
    phone,
  });

  res.json({
    success: true,
    message:
      'Ваше обращение отправлено. Представитель организации свяжется с вами.',
  });
});

// Создание заявки на ремонт / перепланировку
app.post('/api/repair-requests', (req, res) => {
  const {
    residentName,
    apartment,
    phone,
    email,
    workType,
    description,
    preferredDates,
  } = req.body || {};

  if (!residentName || !apartment || !workType || !description) {
    return res.status(400).json({
      error:
        'Поля ФИО, квартира, тип работ и описание обязательны для заполнения',
    });
  }

  const newRequest = {
    id: repairRequestIdCounter++,
    createdAt: new Date().toISOString(),
    residentName,
    apartment,
    phone: phone || null,
    email: email || null,
    workType,
    description,
    preferredDates: preferredDates || null,
    status: 'На рассмотрении',
    statusHistory: [
      {
        status: 'На рассмотрении',
        changedAt: new Date().toISOString(),
        comment: 'Заявка создана жителем через веб-платформу',
      },
    ],
  };

  repairRequests.push(newRequest);

  console.log('Новая заявка на ремонт/перепланировку:', newRequest);

  res.status(201).json({
    success: true,
    request: newRequest,
    message:
      'Заявка отправлена в управляющую компанию. Решение и комментарии будут предоставлены дополнительно.',
  });
});

// Консьерж-сервис (демо)
app.post('/api/concierge', (req, res) => {
  const { topic, message } = req.body || {};
  if (!message || !message.trim()) {
    return res.status(400).json({ error: 'Сообщение обязательно' });
  }
  console.log('Запрос консьержу:', { topic, message });
  res.json({
    success: true,
    message: 'Ваш запрос принят. Консьерж свяжется с вами в ближайшее время.',
  });
});

// Список заявок (для демонстрации; в реальной системе должен быть доступ по роли/авторизации)
app.get('/api/repair-requests', (req, res) => {
  // Сортируем от новых к старым
  const sorted = [...repairRequests].sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
  );
  res.json(sorted);
});

// Для любых остальных маршрутов отдаём SPA
app.get('*', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

