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
  Printer,
  Calendar,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from 'recharts';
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

const PERIOD_OPTIONS = [
  { id: 'week', label: 'Неделя (7 дн.)', days: 7 },
  { id: 'month', label: 'Месяц (30 дн.)', days: 30 },
  { id: 'year', label: 'Год (365 дн.)', days: 365 },
  { id: 'all', label: 'Всё время', days: null },
] as const;

const CHART_COLORS = [
  '#4f46e5',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#64748b',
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
  const [newName, setNewName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedChildId, setSelectedChildId] = useState<number | null>(null);
  const [reportChildFilter, setReportChildFilter] = useState<number | 'all'>('all');
  const [periodFilter, setPeriodFilter] = useState<'week' | 'month' | 'year' | 'all'>('month');
  const [hideNames, setHideNames] = useState(false);
  const [activeTab, setActiveTab] = useState<'record' | 'report'>('record');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [eventTime, setEventTime] = useState(getCurrentLocalDateTime);
  const [durationSec, setDurationSec] = useState<number>(300);
  const [selectedTriggers, setSelectedTriggers] = useState<string[]>([]);
  const [customTrigger, setCustomTrigger] = useState('');
  const [selectedHelped, setSelectedHelped] = useState<string[]>([]);
  const [intensity, setIntensity] = useState<number>(3);
  const [note, setNote] = useState('');
  const [savedBanner, setSavedBanner] = useState(false);

  const [customTriggers, setCustomTriggers] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('trackaut_custom_triggers') || '[]');
    } catch {
      return [];
    }
  });
  const [newTriggerBtn, setNewTriggerBtn] = useState('');

  const [customHelped, setCustomHelped] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('trackaut_custom_helped') || '[]');
    } catch {
      return [];
    }
  });
  const [newHelpedBtn, setNewHelpedBtn] = useState('');

  const profiles = useLiveQuery(() => db.profiles.toArray()) || [];
  const episodes = useLiveQuery(() => db.episodes.orderBy('startTime').reverse().toArray()) || [];

  const handleAddCustomTriggerBtn = () => {
    const val = newTriggerBtn.trim();
    if (!val || TRIGGER_OPTIONS.includes(val) || customTriggers.includes(val)) return;
    const updated = [...customTriggers, val];
    setCustomTriggers(updated);
    localStorage.setItem('trackaut_custom_triggers', JSON.stringify(updated));
    setNewTriggerBtn('');
  };

  const handleAddCustomHelpedBtn = () => {
    const val = newHelpedBtn.trim();
    if (!val || HELPED_OPTIONS.includes(val) || customHelped.includes(val)) return;
    const updated = [...customHelped, val];
    setCustomHelped(updated);
    localStorage.setItem('trackaut_custom_helped', JSON.stringify(updated));
    setNewHelpedBtn('');
  };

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

  const filteredEpisodes = useMemo(() => {
    const periodObj = PERIOD_OPTIONS.find((p) => p.id === periodFilter);
    const cutoffTime =
      periodObj && periodObj.days !== null
        ? Date.now() - periodObj.days * 24 * 60 * 60 * 1000
        : null;

    return episodes.filter((ep) => {
      if (reportChildFilter !== 'all' && ep.childId !== reportChildFilter) {
        return false;
      }
      if (cutoffTime !== null) {
        const epTime = new Date(ep.startTime).getTime();
        if (!isNaN(epTime) && epTime < cutoffTime) {
          return false;
        }
      }
      return true;
    });
  }, [episodes, reportChildFilter, periodFilter]);

  const stats = useMemo(() => {
    const triggerMap: Record<string, number> = {};
    const helpedMap: Record<string, number> = {};
    const dayMap: Record<string, number> = {};
    const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
    let totalIntensity = 0;

    filteredEpisodes.forEach((ep) => {
      totalIntensity += ep.intensity;

      ep.triggers.forEach((t) => {
        triggerMap[t] = (triggerMap[t] || 0) + 1;
      });

      ep.helped.forEach((h) => {
        helpedMap[h] = (helpedMap[h] || 0) + 1;
      });

      const datePart = ep.startTime.slice(0, 10);
      if (datePart) {
        dayMap[datePart] = (dayMap[datePart] || 0) + 1;
        const d = new Date(ep.startTime);
        if (!isNaN(d.getTime())) {
          const jsDay = d.getDay();
          const ruDayIndex = jsDay === 0 ? 6 : jsDay - 1;
          weekdayCounts[ruDayIndex] += 1;
        }
      }
    });

    const topTriggers = Object.entries(triggerMap)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => ({ name, value }));

    const topHelped = Object.entries(helpedMap).sort((a, b) => b[1] - a[1]);

    const timeline = Object.entries(dayMap)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([dateStr, count]) => {
        const [, mm, dd] = dateStr.split('-');
        return { date: `${dd}.${mm}`, count };
      });

    const weekdayData = WEEKDAYS_SHORT.map((day, idx) => ({
      day,
      count: weekdayCounts[idx],
    }));

    const avgIntensity =
      filteredEpisodes.length > 0
        ? (totalIntensity / filteredEpisodes.length).toFixed(1)
        : '0';

    return {
      topTriggers,
      topHelped,
      timeline,
      weekdayData,
      avgIntensity,
    };
  }, [filteredEpisodes]);

  const handlePrintPdfReport = () => {
    window.print();
  };

  const handleExportExcelCsv = () => {
    if (filteredEpisodes.length === 0) {
      alert('Нет записей за выбранный период для выгрузки.');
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
    a.download = `TrackAut-otchet-${periodFilter}-${new Date().toISOString().slice(0, 10)}.csv`;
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

  const currentSubjectTitle = useMemo(() => {
    if (reportChildFilter === 'all') return 'Вся группа';
    const idx = profiles.findIndex((p) => p.id === reportChildFilter);
    if (idx === -1) return 'Выбранный ребёнок';
    return hideNames ? `Ребёнок #${idx + 1}` : profiles[idx].code;
  }, [reportChildFilter, profiles, hideNames]);

  const currentPeriodTitle =
    PERIOD_OPTIONS.find((p) => p.id === periodFilter)?.label || 'Всё время';

  const maxHelpedVal = stats.topHelped.length > 0 ? stats.topHelped[0][1] : 1;

  return (
    <>
      <header className="header no-print">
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
          <div className="tabs-row no-print">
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
              Статистика и отчёты ({episodes.length})
            </button>
          </div>

          {activeTab === 'record' ? (
            <>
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

              {selectedProfile && (
                <form className="card form-card" onSubmit={handleSaveEpisode}>
                  <div className="form-header">
                    <span className="card-title" style={{ marginBottom: 0, color: '#4338ca' }}>
                      2. Новая запись: {hideNames ? `Ребёнок #${selectedIndex + 1}` : selectedProfile.code}
                    </span>
                  </div>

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

                  <div className="form-group">
                    <label className="form-label">Что вызвало перегрузку? (можно выбрать несколько)</label>
                    <div className="chip-group">
                      {[...TRIGGER_OPTIONS, ...customTriggers].map((trigger) => (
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

                    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                      <input
                        type="text"
                        className="input"
                        style={{ padding: '8px 12px', fontSize: 14 }}
                        placeholder="Добавить новую постоянную кнопку триггера..."
                        value={newTriggerBtn}
                        onChange={(e) => setNewTriggerBtn(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddCustomTriggerBtn())}
                      />
                      <button type="button" className="btn-primary" onClick={handleAddCustomTriggerBtn}>
                        + Кнопка
                      </button>
                    </div>

                    <input
                      type="text"
                      className="input"
                      style={{ marginTop: 10, width: '100%' }}
                      maxLength={80}
                      placeholder="Разовая причина («Своё»)..."
                      value={customTrigger}
                      onChange={(e) => setCustomTrigger(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Что помогло успокоить?</label>
                    <div className="chip-group">
                      {[...HELPED_OPTIONS, ...customHelped].map((item) => (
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

                    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                      <input
                        type="text"
                        className="input"
                        style={{ padding: '8px 12px', fontSize: 14 }}
                        placeholder="Добавить новую постоянную кнопку помощи..."
                        value={newHelpedBtn}
                        onChange={(e) => setNewHelpedBtn(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddCustomHelpedBtn())}
                      />
                      <button type="button" className="btn-primary" onClick={handleAddCustomHelpedBtn}>
                        + Кнопка
                      </button>
                    </div>
                  </div>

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
                      Запись сохранена! Перейдите во вкладку «Статистика и отчёты», чтобы увидеть графики.
                    </div>
                  )}
                </form>
              )}
            </>
          ) : (
            <>
              <div className="print-only-header">
                <h2>TrackAut · Отчёт по сенсорным перегрузкам</h2>
                <p>
                  Объект наблюдения: <strong>{currentSubjectTitle}</strong> · Период:{' '}
                  <strong>{currentPeriodTitle}</strong> · Дата формирования:{' '}
                  {new Date().toLocaleDateString('ru-RU')}
                </p>
              </div>

              <section className="card no-print">
                <div className="card-title" style={{ marginBottom: 8 }}>
                  1. Выберите ребёнка
                </div>
                <div className="filter-pills" style={{ marginBottom: 14 }}>
                  <button
                    type="button"
                    className={`filter-pill ${reportChildFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setReportChildFilter('all')}
                  >
                    Вся группа
                  </button>

                  {profiles.map((p, index) => {
                    const label = hideNames ? `Ребёнок #${index + 1}` : p.code;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`filter-pill ${reportChildFilter === p.id ? 'active' : ''}`}
                        onClick={() => setReportChildFilter(p.id!)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div className="card-title" style={{ marginBottom: 8 }}>
                  <Calendar size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  2. Период отчёта
                </div>
                <div className="filter-pills" style={{ marginBottom: 16 }}>
                  {PERIOD_OPTIONS.map((per) => (
                    <button
                      key={per.id}
                      type="button"
                      className={`filter-pill period-pill ${periodFilter === per.id ? 'active' : ''}`}
                      onClick={() => setPeriodFilter(per.id)}
                    >
                      {per.label}
                    </button>
                  ))}
                </div>

                <div className="export-actions-bar">
                  <button type="button" className="btn-pdf" onClick={handlePrintPdfReport}>
                    <Printer size={17} />
                    Скачать отчёт с графиками (PDF / Печать)
                  </button>

                  <button type="button" className="btn-excel" onClick={handleExportExcelCsv}>
                    <FileSpreadsheet size={17} />
                    Таблица для Excel (.csv)
                  </button>
                </div>
              </section>

              <section className="card">
                <div className="card-title">
                  Сводка: {currentSubjectTitle} · {currentPeriodTitle}
                </div>
                <div className="kpi-grid">
                  <div className="kpi-box">
                    <div className="kpi-num">{filteredEpisodes.length}</div>
                    <div className="kpi-label">Всего эпизодов</div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-num">{stats.avgIntensity} / 5</div>
                    <div className="kpi-label">Средняя интенсивность</div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-num" style={{ fontSize: 15 }}>
                      {stats.topTriggers[0] ? stats.topTriggers[0].name : '—'}
                    </div>
                    <div className="kpi-label">Ведущий триггер</div>
                  </div>
                </div>
              </section>

              {filteredEpisodes.length === 0 ? (
                <section className="card">
                  <p style={{ color: '#64748b', fontSize: 14 }}>
                    За выбранный период («{currentPeriodTitle}») записей пока нет. Попробуйте переключить период на «Год» или «Всё время».
                  </p>
                </section>
              ) : (
                <>
                  <section className="card">
                    <div className="card-title">1. Динамика эпизодов по датам</div>
                    <div style={{ width: '100%', height: 220 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={stats.timeline} margin={{ top: 10, right: 16, left: -20, bottom: 0 }}>
                          <defs>
                            <linearGradient id="colorCount" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.35} />
                              <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                          <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                          <Tooltip
                            contentStyle={{
                              borderRadius: 12,
                              border: '1px solid #e2e8f0',
                              boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                            }}
                            formatter={(val: unknown) => [`${val} эп.`, 'Перегрузок']}
                          />
                          <Area
                            type="monotone"
                            dataKey="count"
                            stroke="#4f46e5"
                            strokeWidth={3}
                            fillOpacity={1}
                            fill="url(#colorCount)"
                            isAnimationActive={false}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </section>

                  <section className="card">
                    <div className="card-title">2. Соотношение причин (триггеров)</div>
                    <div className="donut-layout">
                      <div style={{ width: 210, height: 210, flexShrink: 0 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={stats.topTriggers}
                              dataKey="value"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              innerRadius={52}
                              outerRadius={85}
                              paddingAngle={3}
                              isAnimationActive={false}
                            >
                              {stats.topTriggers.map((_, idx) => (
                                <Cell
                                  key={`cell-${idx}`}
                                  fill={CHART_COLORS[idx % CHART_COLORS.length]}
                                />
                              ))}
                            </Pie>
                            <Tooltip formatter={(val: unknown) => [`${val} раз`, 'Повторений']} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>

                      <div className="donut-legend">
                        {stats.topTriggers.map((item, idx) => (
                          <div key={item.name} className="legend-row">
                            <div className="legend-left">
                              <span
                                className="legend-dot"
                                style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                              />
                              <span className="legend-name">{item.name}</span>
                            </div>
                            <span className="legend-val">{item.value} раз</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>

                  <div className="two-col-charts">
                    <section className="card" style={{ marginBottom: 0 }}>
                      <div className="card-title">3. Нагрузка по дням недели</div>
                      <div style={{ width: '100%', height: 185 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={stats.weekdayData} margin={{ top: 10, right: 8, left: -24, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                            <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                            <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                            <Tooltip formatter={(val: unknown) => [`${val} эп.`, 'Эпизодов']} />
                            <Bar
                              dataKey="count"
                              fill="#6366f1"
                              radius={[6, 6, 0, 0]}
                              maxBarSize={28}
                              isAnimationActive={false}
                            />
                          </BarChart>
                        </ResponsiveContainer>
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

              <section className="card" style={{ marginTop: 18 }}>
                <div className="card-title">
                  Детализация эпизодов ({filteredEpisodes.length})
                </div>

                {filteredEpisodes.length === 0 ? (
                  <p style={{ color: '#64748b', fontSize: 14 }}>Записей за этот период нет.</p>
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
                              className="btn-delete no-print"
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

          <section className="card no-print" style={{ background: '#f8fafc', borderStyle: 'dashed' }}>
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
