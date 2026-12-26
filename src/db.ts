import Dexie, { type EntityTable } from 'dexie';

// 1. айдишник, без фио. 
export interface ChildProfile {
  id?: number;
  code: string;       // Например: "#101" или "Группа А - 3"
  note?: string;      // Короткая пометка
  createdAt: string;  // Дата создания карточки
}
// 2. Один эпизод перегрузки по модели ABC
export interface OverloadEpisode {
  id?: number;
  childId: number;        // Ссылка на ID профиля ребёнка
  startTime: string;      // Точное время начала
  durationSec: number;    // Длительность в секундах
  triggers: string[];     // Причины / триггеры
  behaviors: string[];    // Проявления (крик, агрессия и т.д.)
  intensity: number;      // Интенсивность от 1 до 5
  helped: string[];       // Что помогло успокоить
  note?: string;          // Дополнительная заметка
}

// 3. База данных TrackAutDB в браузере
const db = new Dexie('TrackAutDB') as Dexie & {
  profiles: EntityTable<ChildProfile, 'id'>;
  episodes: EntityTable<OverloadEpisode, 'id'>;
};

// 4. Таблицы и поля для быстрого поиска
db.version(1).stores({
  profiles: '++id, code',
  episodes: '++id, childId, startTime'
});

export { db };
