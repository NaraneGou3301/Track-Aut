import { useState, useRef, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  UserPlus,
  Eye,
  EyeOff,
  Trash2,
  Download,
  Upload,
  ShieldCheck,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  BarChart3,
  PlusCircle,
} from 'lucide-react';
import { db } from './db';
import './App.css';

const TRIGGER_OPTIONS = [
  'Громкий звук',
  'Яркий свет',
  'Смена занятия',
  'Усталость',
  'Отказ / требование',
  'Тактильный контакт',
  'Много людей',
];

const HELPED_OPTIONS = [
  'Наушники',
  'Тихий угол',
  'Утяжелённое одеяло / объятия',
  'Сенсорная игрушка',
  'Переключение внимания',
  'Вода / перекус',
  'Тихая тёмная комната (один на пару минут)',
];

const DURATION_OPTIONS = [
  { label: '< 2 мин', sec: 120 },
  { label: '5 мин', sec: 300 },
  { label: '15 мин', sec: 900 },
  { label: '30+ мин', sec: 1800 },
];

const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function getInitials(name: string) {
  const clean = name.replace(/^#/, '').trim();
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function getCurrentLocalDateTime() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

export function App() {
  // Профили и навигация
  const [newName, setNewName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedChildId, setSelectedChildId] = useState<number | null>(null);
  const [reportChildFilter, setReportChildFilter] = useState<number | 'all'>('all');
  const [hideNames, setHideNames] = useState(false);
  const [activeTab, setActiveTab] = useState<'record' | 'report'>('record');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Поля формы записи перегрузки
  const [eventTime, setEventTime] = useState(getCurrentLocalDateTime);
  const [durationSec, setDurationSec] = useState<number>(300);
  const [selectedTriggers, setSelectedTriggers] = useState<string[]>([]);
  const [customTrigger, setCustomTrigger] = useState('');
  const [selectedHelped, setSelectedHelped] = useState<string[]>([]);
  const [intensity, setIntensity] = useState<number>(3);
  const [note, setNote] = useState('');
  const [savedBanner, setSavedBanner] = useState(false);

  const profiles = useLiveQuery(() => db.profiles.toArray()) || [];
  const episodes = useLiveQuery(() => db.episodes.orderBy('startTime').reverse().toArray()) || [];

  const toggleItem = (list: string[], setList: (val: string[]) => void, item: string) => {
    if (list.includes(item)) {
      setList(list.filter((i) => i !== item));
    } else {
      setList([...list, item]);
    }
  };

  const handleAddProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const trimmed = newName.replace(/\s+/g, ' ').trim();
    if (!trimmed) return;

    if (trimmed.length > 25) {
      setErrorMsg('Имя слишком длинное (максимум 25 символов).');
      return;
    }

    const isDuplicate = profiles.some(
      (p) => p.code.toLowerCase() === trimmed.toLowerCase()
    );
    if (isDuplicate) {
      setErrorMsg('Ребёнок с таким именем уже есть в списке.');
      return;
    }

    const id = await db.profiles.add({
      code: trimmed,
      createdAt: new Date().toISOString(),
    });

    setNewName('');
    setSelectedChildId(Number(id));
  };

  const handleDeleteProfile = async (e: React.MouseEvent, id: number, name: string) => {
    e.stopPropagation();
    const label = hideNames ? 'этого ребёнка' : `«${name}»`;
    if (!window.confirm(`Удалить карточку ${label} и все связанные записи перегрузок?`)) {
      return;
    }

    await db.transaction('rw', db.profiles, db.episodes, async () => {
      await db.episodes.where('childId').equals(id).delete();
      await db.profiles.delete(id);
    });

    if (selectedChildId === id) {
      setSelectedChildId(null);
    }
    if (reportChildFilter === id) {
      setReportChildFilter('all');
    }
  };

  const handleSaveEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChildId) return;

    const finalTriggers = [...selectedTriggers];
    const cleanCustom = customTrigger.trim();
    if (cleanCustom) {
      finalTriggers.push(`Своё: ${cleanCustom}`);
    }

    if (finalTriggers.length === 0) {
      alert('Выберите хотя бы одну причину (триггер) или напишите в поле «Своё».');
      return;
    }

    await db.episodes.add({
      childId: selectedChildId,
      startTime: eventTime || getCurrentLocalDateTime(),
      durationSec,
      triggers: finalTriggers,
      behaviors: [],
      intensity,
      helped: selectedHelped,
      note: note.trim() || undefined,
    });

    setSelectedTriggers([]);
    setCustomTrigger('');
    setSelectedHelped([]);
    setIntensity(3);
    setNote('');
    setEventTime(getCurrentLocalDateTime());
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  const handleDeleteEpisode = async (id: number) => {
    if (!window.confirm('Удалить эту запись о перегрузке?')) return;
    await db.episodes.delete(id);
  };

  // Отфильтрованные эпизоды для отчёта (по всей группе или конкретному ребёнку)
  const filteredEpisodes = useMemo(() => {
    if (reportChildFilter === 'all') return episodes;
    return episodes.filter((ep) => ep.childId === reportChildFilter);
  }, [episodes, reportChildFilter]);

  // Расчёт данных для 3 графиков (Триггеры, Динамика по дням, Дни недели + Что помогло)
  const stats = useMemo(() => {
    const triggerMap: Record<string, number> = {};
    const helpedMap: Record<string, number> = {};
    const dayMap: Record<string, number> = {};
    const weekdayCounts = [0, 0, 0, 0, 0, 0, 0]; // Пн..Вс
    let totalIntensity = 0;

    filteredEpisodes.forEach((ep) => {
      totalIntensity += ep.intensity;

      ep.triggers.forEach((t) => {
        triggerMap[t] = (triggerMap[t] || 0) + 1;
      });

      ep.helped.forEach((h) => {
        helpedMap[h] = (helpedMap[h] || 0) + 1;
      });

      const datePart = ep.startTime.slice(0, 10); // YYYY-MM-DD
      if (datePart) {
        dayMap[datePart] = (dayMap[datePart] || 0) + 1;
        const d = new Date(ep.startTime);
        if (!isNaN(d.getTime())) {
          // getDay(): 0 = Вс, 1 = Пн ... 6 = Сб -> преобразуем в 0 = Пн ... 6 = Вс
          const jsDay = d.getDay();
          const ruDayIndex = jsDay === 0 ? 6 : jsDay - 1;
          weekdayCounts[ruDayIndex] += 1;
        }
      }
    });

    const topTriggers = Object.entries(triggerMap)
      .sort((a, b) => b[1] - a[1]);

    const topHelped = Object.entries(helpedMap)
      .sort((a, b) => b[1] - a[1]);

    // Последние 10 активных дат по возрастанию для линейного графика динамики
    const timeline = Object.entries(dayMap)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-10)
      .map(([dateStr, count]) => {
        const [, mm, dd] = dateStr.split('-');
        return { label: `${dd}.${mm}`, count };
      });

    const avgIntensity =
      filteredEpisodes.length > 0
        ? (totalIntensity / filteredEpisodes.length).toFixed(1)
        : '0';

    return {
      topTriggers,
      topHelped,
      timeline,
      weekdayCounts,
      avgIntensity,
    };
  }, [filteredEpisodes]);

  // Выгрузка в CSV (учитывает выбранный фильтр: вся группа или конкретный ребёнок)
  const handleExportExcelSkeleton = () => {
    if (filteredEpisodes.length === 0) {
      alert('Нет записей для выгрузки в отчёт.');
      return;
    }

    const headers = [
      'Дата и время',
      'Ребёнок',
      'Длительность (мин)',
      'Интенсивность (1-5)',
      'Причины (триггеры)',
      'Что помогло',
      'Заметка',
    ];

    const rows = filteredEpisodes.map((ep) => {
      const idx = profiles.findIndex((p) => p.id === ep.childId);
      const childLabel =
        idx === -1
          ? `ID #${ep.childId}`
          : hideNames
            ? `Ребёнок #${idx + 1}`
            : profiles[idx].code;

      const cleanDate = ep.startTime.replace('T', ' ');
      const mins = Math.round(ep.durationSec / 60);
      const triggersStr = ep.triggers.join('; ');
      const helpedStr = ep.helped.join('; ');
      const noteStr = (ep.note || '').replace(/"/g, '""');

      return [
        `"${cleanDate}"`,
        `"${childLabel}"`,
        mins,
        ep.intensity,
        `"${triggersStr}"`,
        `"${helpedStr}"`,
        `"${noteStr}"`,
      ].join(';');
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TrackAut-otchet-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBackup = async () => {
    const allProfiles = await db.profiles.toArray();
    const allEpisodes = await db.episodes.toArray();

    const backupData = {
      app: 'TrackAut',
      version: 1,
      exportedAt: new Date().toISOString(),
      profiles: allProfiles,
      episodes: allEpisodes,
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TrackAut-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const data = JSON.parse(text);

      if (data.app !== 'TrackAut' || !Array.isArray(data.profiles) || !Array.isArray(data.episodes)) {
        alert('Ошибка: выбран неподходящий или повреждённый файл копии.');
        return;
      }

      if (!window.confirm('Восстановить данные из файла? Текущие записи будут заменены.')) {
        return;
      }

      await db.transaction('rw', db.profiles, db.episodes, async () => {
        await db.profiles.clear();
        await db.episodes.clear();
        await db.profiles.bulkAdd(data.profiles);
        await db.episodes.bulkAdd(data.episodes);
      });

      setSelectedChildId(null);
      setReportChildFilter('all');
      alert('Данные успешно восстановлены!');
    } catch {
      alert('Не удалось прочитать файл. Убедитесь, что это JSON-копия TrackAut.');
    } finally {
      e.target.value = '';
    }
  };

  const selectedIndex = profiles.findIndex((p) => p.id === selectedChildId);
  const selectedProfile = selectedIndex !== -1 ? profiles[selectedIndex] : undefined;

  // Координаты для SVG линейного графика динамики по дням
  const maxTimelineVal = Math.max(...stats.timeline.map((t) => t.count), 1);
  const maxTriggerVal = stats.topTriggers.length > 0 ? stats.topTriggers[0][1] : 1;
  const maxHelpedVal = stats.topHelped.length > 0 ? stats.topHelped[0][1] : 1;
  const maxWeekdayVal = Math.max(...stats.weekdayCounts, 1);

  return (
    <>
      <header className="header">
        <div className="header-inner">
          <div>
            <h1>TrackAut</h1>
            <div className="header-subtitle">
              Группа · {profiles.length} детей · {episodes.length} записей
            </div>
          </div>

          <button
            type="button"
            className="btn-ghost"
            onClick={() => setHideNames(!hideNames)}
            title="Скрыть имена для отчёта или врача"
          >
            {hideNames ? <Eye size={16} /> : <EyeOff size={16} />}
            {hideNames ? 'Показать' : 'Скрыть имена'}
          </button>
        </div>
      </header>

      <div className="app-container">
        <main className="content">
          {/* Переключатель экранов */}
          <div className="tabs-row">
            <button
              type="button"
              className={`tab-btn ${activeTab === 'record' ? 'active' : ''}`}
              onClick={() => setActiveTab('record')}
            >
              <PlusCircle size={17} />
              Дневник и запись
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'report' ? 'active' : ''}`}
              onClick={() => setActiveTab('report')}
            >
              <BarChart3 size={17} />
              Статистика и графики ({episodes.length})
            </button>
          </div>

          {activeTab === 'record' ? (
            <>
              {/* 1. Добавление ребёнка */}
              <section className="card">
                <div className="card-title">Добавить ребёнка (Имя и буква фамилии)</div>
                <form className="input-row" onSubmit={handleAddProfile}>
                  <input
                    type="text"
                    className="input"
                    maxLength={25}
                    placeholder="Например: Артём К."
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                  />
                  <button type="submit" className="btn-primary" title="Добавить">
                    <UserPlus size={20} />
                  </button>
                </form>
                {errorMsg && (
                  <p style={{ color: '#dc2626', fontSize: 13, marginTop: 8 }}>{errorMsg}</p>
                )}
              </section>

              {/* 2. Выбор ребёнка */}
              <section className="card">
                <div className="card-title">1. Выберите ребёнка</div>

                {profiles.length === 0 ? (
                  <p style={{ color: '#64748b', fontSize: 14, lineHeight: 1.5 }}>
                    Список пока пуст. Добавьте детей из группы выше (только имя и букву фамилии).
                  </p>
                ) : (
                  <div className="children-grid">
                    {profiles.map((profile, index) => {
                      const displayName = hideNames ? `Ребёнок #${index + 1}` : profile.code;
                      const avatarText = hideNames ? `#${index + 1}` : getInitials(profile.code);
                      const count = episodes.filter((ep) => ep.childId === profile.id).length;

                      return (
                        <div
                          key={profile.id}
                          role="button"
                          tabIndex={0}
                          className={`child-card ${selectedChildId === profile.id ? 'active' : ''}`}
                          onClick={() => setSelectedChildId(profile.id!)}
                        >
                          <div className="child-card-left">
                            <div className="avatar">{avatarText}</div>
                            <div className="child-info">
                              <div className="child-name">{displayName}</div>
                              <div className="child-meta">
                                ID #{index + 1} · Записей: {count}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <button
                              type="button"
                              className="btn-icon-stat"
                              title="Смотреть статистику этого ребёнка"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReportChildFilter(profile.id!);
                                setActiveTab('report');
                              }}
                            >
                              <BarChart3 size={16} />
                            </button>

                            <button
                              type="button"
                              className="btn-delete"
                              title="Удалить карточку"
                              onClick={(e) => handleDeleteProfile(e, profile.id!, profile.code)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 3. Форма записи перегрузки */}
              {selectedProfile && (
                <form className="card form-card" onSubmit={handleSaveEpisode}>
                  <div className="form-header">
                    <span className="card-title" style={{ marginBottom: 0, color: '#1e40af' }}>
                      2. Новая запись: {hideNames ? `Ребёнок #${selectedIndex + 1}` : selectedProfile.code}
                    </span>
                  </div>

                  {/* Дата, время и длительность */}
                  <div className="form-group">
                    <label className="form-label">
                      <Clock size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      Когда произошло и сколько длилось
                    </label>
                    <div className="time-duration-row">
                      <input
                        type="datetime-local"
                        className="input"
                        value={eventTime}
                        onChange={(e) => setEventTime(e.target.value)}
                      />
                      <div className="chip-group">
                        {DURATION_OPTIONS.map((opt) => (
                          <button
                            key={opt.sec}
                            type="button"
                            className={`chip ${durationSec === opt.sec ? 'selected' : ''}`}
                            onClick={() => setDurationSec(opt.sec)}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Интенсивность */}
                  <div className="form-group">
                    <label className="form-label">Сила перегрузки (от 1 — лёгкая до 5 — сильная)</label>
                    <div className="intensity-row">
                      {[1, 2, 3, 4, 5].map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          className={`intensity-btn ${intensity === lvl ? 'selected' : ''}`}
                          onClick={() => setIntensity(lvl)}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Причины (триггеры) */}
                  <div className="form-group">
                    <label className="form-label">Что вызвало перегрузку? (можно выбрать несколько)</label>
                    <div className="chip-group">
                      {TRIGGER_OPTIONS.map((trigger) => (
                        <button
                          key={trigger}
                          type="button"
                          className={`chip ${selectedTriggers.includes(trigger) ? 'selected' : ''}`}
                          onClick={() => toggleItem(selectedTriggers, setSelectedTriggers, trigger)}
                        >
                          {trigger}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      className="input"
                      style={{ marginTop: 10, width: '100%' }}
                      maxLength={80}
                      placeholder="Своё (если причины нет в списке)..."
                      value={customTrigger}
                      onChange={(e) => setCustomTrigger(e.target.value)}
                    />
                  </div>

                  {/* Что помогло успокоить */}
                  <div className="form-group">
                    <label className="form-label">Что помогло успокоить?</label>
                    <div className="chip-group">
                      {HELPED_OPTIONS.map((item) => (
                        <button
                          key={item}
                          type="button"
                          className={`chip chip-green ${selectedHelped.includes(item) ? 'selected' : ''}`}
                          onClick={() => toggleItem(selectedHelped, setSelectedHelped, item)}
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Заметка */}
                  <div className="form-group">
                    <label className="form-label">Короткая заметка (необязательно)</label>
                    <input
                      type="text"
                      className="input"
                      style={{ width: '100%' }}
                      maxLength={150}
                      placeholder="Например: не выспался, перед этим был логопед..."
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </div>

                  <button type="submit" className="btn-save">
                    Сохранить эпизод в дневник
                  </button>

                  {savedBanner && (
                    <div className="saved-banner">
                      <CheckCircle2 size={18} />
                      Запись сохранена! Можете посмотреть графики во вкладке «Статистика и графики».
                    </div>
                  )}
                </form>
              )}
            </>
          ) : (
            /* Вкладка: Наглядная статистика и графики */
            <>
              {/* Фильтр по ребёнку + кнопка Excel */}
              <section className="card">
                <div className="card-title">Выберите ребёнка для просмотра статистики</div>
                <div className="filter-pills">
                  <button
                    type="button"
                    className={`filter-pill ${reportChildFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setReportChildFilter('all')}
                  >
                    Вся группа ({episodes.length})
                  </button>

                  {profiles.map((p, index) => {
                    const count = episodes.filter((ep) => ep.childId === p.id).length;
                    const label = hideNames ? `Ребёнок #${index + 1}` : p.code;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`filter-pill ${reportChildFilter === p.id ? 'active' : ''}`}
                        onClick={() => setReportChildFilter(p.id!)}
                      >
                        {label} ({count})
                      </button>
                    );
                  })}
                </div>

                {/* Сводные цифры */}
                <div className="kpi-grid">
                  <div className="kpi-box">
                    <div className="kpi-num">{filteredEpisodes.length}</div>
                    <div className="kpi-label">Всего эпизодов</div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-num">{stats.avgIntensity} / 5</div>
                    <div className="kpi-label">Средняя сила</div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-num" style={{ fontSize: 15 }}>
                      {stats.topTriggers[0] ? stats.topTriggers[0][0] : '—'}
                    </div>
                    <div className="kpi-label">Главный триггер</div>
                  </div>
                </div>
              </section>

              {filteredEpisodes.length === 0 ? (
                <section className="card">
                  <p style={{ color: '#64748b', fontSize: 14 }}>
                    Для выбранного фильтра пока нет записей. Добавьте эпизоды во вкладке «Дневник и запись», чтобы увидеть графики.
                  </p>
                </section>
              ) : (
                <>
                  {/* ГРАФИК 1: Горизонтальная столбчатая диаграмма триггеров */}
                  <section className="card">
                    <div className="card-title">1. Главные триггеры (причины перегрузок)</div>
                    <div className="bar-chart">
                      {stats.topTriggers.map(([label, count]) => {
                        const pct = Math.round((count / maxTriggerVal) * 100);
                        return (
                          <div key={label} className="bar-row">
                            <div className="bar-info">
                              <span className="bar-name">{label}</span>
                              <span className="bar-val">{count} раз</span>
                            </div>
                            <div className="bar-track">
                              <div className="bar-fill blue" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* ГРАФИК 2: Линейный график динамики по дням */}
                  <section className="card">
                    <div className="card-title">2. Динамика по дням (количество перегрузок)</div>
                    {stats.timeline.length < 2 ? (
                      <p style={{ color: '#64748b', fontSize: 13 }}>
                        Добавьте записи за 2 и более разных дня, чтобы увидеть линию тренда. Сейчас за {stats.timeline[0]?.label}: <strong>{stats.timeline[0]?.count}</strong> эпизод(ов).
                      </p>
                    ) : (
                      <div className="line-chart-wrap">
                        <svg viewBox="0 0 500 160" className="line-chart-svg">
                          {/* Горизонтальная сетка */}
                          <line x1="30" y1="20" x2="470" y2="20" stroke="#e2e8f0" strokeDasharray="4" />
                          <line x1="30" y1="75" x2="470" y2="75" stroke="#e2e8f0" strokeDasharray="4" />
                          <line x1="30" y1="130" x2="470" y2="130" stroke="#cbd5e1" />

                          {/* Линия тренда */}
                          <polyline
                            fill="none"
                            stroke="#2563eb"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={stats.timeline
                              .map((pt, i) => {
                                const x =
                                  30 +
                                  (i * 440) / Math.max(stats.timeline.length - 1, 1);
                                const y = 130 - (pt.count / maxTimelineVal) * 100;
                                return `${x},${y}`;
                              })
                              .join(' ')}
                          />

                          {/* Точки и подписи дат */}
                          {stats.timeline.map((pt, i) => {
                            const x =
                              30 + (i * 440) / Math.max(stats.timeline.length - 1, 1);
                            const y = 130 - (pt.count / maxTimelineVal) * 100;
                            return (
                              <g key={pt.label}>
                                <circle cx={x} cy={y} r="5" fill="#2563eb" stroke="#ffffff" strokeWidth="2" />
                                <text
                                  x={x}
                                  y={y - 10}
                                  textAnchor="middle"
                                  fontSize="12"
                                  fontWeight="700"
                                  fill="#1e293b"
                                >
                                  {pt.count}
                                </text>
                                <text
                                  x={x}
                                  y="150"
                                  textAnchor="middle"
                                  fontSize="11"
                                  fill="#64748b"
                                >
                                  {pt.label}
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      </div>
                    )}
                  </section>

                  {/* ГРАФИК 3: Дни недели + Что лучше всего успокаивает */}
                  <div className="two-col-charts">
                    <section className="card" style={{ marginBottom: 0 }}>
                      <div className="card-title">3. Нагрузка по дням недели</div>
                      <div className="weekday-chart">
                        {WEEKDAYS_SHORT.map((day, idx) => {
                          const cnt = stats.weekdayCounts[idx];
                          const heightPct = Math.round((cnt / maxWeekdayVal) * 100);
                          return (
                            <div key={day} className="weekday-col">
                              <span className="weekday-val">{cnt > 0 ? cnt : ''}</span>
                              <div className="weekday-bar-wrap">
                                <div
                                  className="weekday-bar"
                                  style={{ height: `${Math.max(heightPct, cnt > 0 ? 12 : 4)}%` }}
                                />
                              </div>
                              <span className="weekday-label">{day}</span>
                            </div>
                          );
                        })}
                      </div>
                    </section>

                    <section className="card" style={{ marginBottom: 0 }}>
                      <div className="card-title">4. Что лучше успокаивает</div>
                      {stats.topHelped.length === 0 ? (
                        <p style={{ color: '#64748b', fontSize: 13 }}>Пока не отмечено</p>
                      ) : (
                        <div className="bar-chart">
                          {stats.topHelped.map(([label, count]) => {
                            const pct = Math.round((count / maxHelpedVal) * 100);
                            return (
                              <div key={label} className="bar-row">
                                <div className="bar-info">
                                  <span className="bar-name">{label}</span>
                                  <span className="bar-val">{count}</span>
                                </div>
                                <div className="bar-track">
                                  <div className="bar-fill green" style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  </div>
                </>
              )}

              {/* Журнал записей и выгрузка в Excel */}
              <section className="card" style={{ marginTop: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
                  <div className="card-title" style={{ marginBottom: 0 }}>
                    Журнал записей ({filteredEpisodes.length})
                  </div>

                  <button type="button" className="btn-excel" onClick={handleExportExcelSkeleton}>
                    <FileSpreadsheet size={17} />
                    Скачать в Excel (.csv)
                  </button>
                </div>

                {filteredEpisodes.length === 0 ? (
                  <p style={{ color: '#64748b', fontSize: 14 }}>Записей пока нет.</p>
                ) : (
                  <div className="episodes-list">
                    {filteredEpisodes.map((ep) => {
                      const idx = profiles.findIndex((p) => p.id === ep.childId);
                      const childName =
                        idx === -1
                          ? 'Удалённый профиль'
                          : hideNames
                            ? `Ребёнок #${idx + 1}`
                            : profiles[idx].code;

                      return (
                        <div key={ep.id} className="episode-item">
                          <div className="episode-top">
                            <div>
                              <strong>{childName}</strong>
                              <span className="episode-date">
                                {' · '}
                                {ep.startTime.replace('T', ' ')} · ~{Math.round(ep.durationSec / 60)} мин · Сила {ep.intensity}/5
                              </span>
                            </div>
                            <button
                              type="button"
                              className="btn-delete"
                              title="Удалить запись"
                              onClick={() => handleDeleteEpisode(ep.id!)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>

                          <div className="episode-tags">
                            <span className="tag-label">Причины:</span> {ep.triggers.join(', ')}
                          </div>

                          {ep.helped.length > 0 && (
                            <div className="episode-tags">
                              <span className="tag-label">Помогло:</span> {ep.helped.join(', ')}
                            </div>
                          )}

                          {ep.note && (
                            <div className="episode-note">Заметка: {ep.note}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {/* Панель резервного копирования */}
          <section className="card" style={{ background: '#f8fafc', borderStyle: 'dashed' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#475569', fontSize: 13 }}>
                <ShieldCheck size={16} color="#16a34a" />
                <span>Данные хранятся только на этом устройстве</span>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn-small" onClick={handleExportBackup}>
                  <Download size={14} />
                  Копия
                </button>

                <button type="button" className="btn-small" onClick={() => fileInputRef.current?.click()}>
                  <Upload size={14} />
                  Восстановить
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  style={{ display: 'none' }}
                  onChange={handleImportBackup}
                />
              </div>
            </div>
          </section>
        </main>
      </div>
    </>
  );
}

export default App;
