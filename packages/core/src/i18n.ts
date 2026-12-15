// Language of library texts: session statuses, texture labels, scene layers, names of presets, engines and export options.
// Russian by default (plugin texts are written in Russian); English comes from EnginePlugin.i18n (attached by the registry).
// Model details (Model.info) and format error messages are still in Russian.
import type { EngineTexts, EnginePlugin, ExportField, ExporterPlugin, GamePreset } from './plugin';

/** English texts of attached engines (filled by Registry.use). */
const EN: Required<Pick<EngineTexts, 'groups' | 'presets' | 'exporters'>> = { groups: {}, presets: {}, exporters: {} };
/** Add an engine's texts (called by the registry when the engine is attached). */
export function registerTexts(e: EnginePlugin): void {
  const t = e.i18n?.en;
  if (!t) return;
  Object.assign(EN.groups, t.groups);
  Object.assign(EN.presets, t.presets);
  Object.assign(EN.exporters, t.exporters);
}

export type Locale = 'ru' | 'en';
let locale: Locale = 'ru';

export function setLocale(l: Locale): void { locale = l; }
export function getLocale(): Locale { return locale; }

const MSG: Record<string, { ru: string; en: string }> = {
  'session.readingArchive': { ru: 'Чтение архива {name}…', en: 'Reading archive {name}…' },
  'session.archiveError': { ru: 'Ошибка архива: {error}', en: 'Archive error: {error}' },
  'session.archives': { ru: 'Архивов: {n}', en: 'Archives: {n}' },
  'session.archivesSkipped': { ru: 'Архивов: {n}; пропущено файлов: {k} ({list})', en: 'Archives: {n}; files skipped: {k} ({list})' },
  'session.indexing': { ru: 'Индексация папки: файлов {n}', en: 'Indexing folder: {n} files' },
  'session.folderTextures': { ru: 'Индексация текстур папки…', en: 'Indexing folder textures…' },
  'session.findArchives': { ru: 'Поиск архивов в папке…', en: 'Looking for archives in the folder…' },
  'session.loadingName': { ru: 'Загрузка {name}…', en: 'Loading {name}…' },
  'session.companions': { ru: 'Запомнено: {list} — теперь выберите сами архивы', en: 'Remembered: {list} — now choose the archives themselves' },
  'session.cleared': { ru: 'Ресурсы очищены: архивы, папки и текстуры закрыты', en: 'Resources cleared: archives, folders and textures closed' },
  'session.folder': { ru: 'Папка «{name}»: файлов {n}', en: 'Folder "{name}": {n} files' },
  'session.dict': { ru: '{id} {name}: текстур {n}', en: '{id} {name}: {n} textures' },
  'session.dictErrors': { ru: ', ошибок {n} ({first})', en: ', {n} errors ({first})' },
  'session.dictError': { ru: 'Ошибка {id}: {error}', en: '{id} error: {error}' },
  'session.noModel': { ru: 'Нет файла модели, подходящего под выбранный формат', en: 'No model file matches the selected format' },
  'session.loading': { ru: 'Загрузка…', en: 'Loading…' },
  'session.loaded': { ru: 'Загружено: {name}', en: 'Loaded: {name}' },
  'session.error': { ru: 'Ошибка: {error}', en: 'Error: {error}' },
  'session.noMotionModel': { ru: 'Сначала загрузите модель, поддерживающую внешние анимации', en: 'Load a model that supports external animations first' },
  'session.motionsAdded': { ru: 'Добавлено анимаций: {n} ({name})', en: 'Animations added: {n} ({name})' },
  'session.motionError': { ru: 'Ошибка анимации: {error}', en: 'Animation error: {error}' },
  'tex.noFile': { ru: 'нет файла', en: 'no file' },
  'tex.error': { ru: 'ошибка: {error}', en: 'error: {error}' },
  'tex.normalNoFile': { ru: 'N нет файла', en: 'N no file' },
  'tex.pbrFactors': { ru: ' (множители)', en: ' (factors)' },
  'scene.model': { ru: 'Модель', en: 'Model' },
  'scene.geometry': { ru: 'Геометрия уровня', en: 'Level geometry' },
  'scene.objects': { ru: 'Объекты', en: 'Objects' },
  'scene.otherObjects': { ru: 'объекты', en: 'objects' },
  'scene.mesh': { ru: 'меш {i}', en: 'mesh {i}' },
  'scene.meshes': { ru: '{n} меш.', en: '{n} meshes' },
  'scene.tris': { ru: '{n} тр.', en: '{n} tris' },
};

/** Text by key with {parameter} substitution. */
export function tr(key: string, params: Record<string, string | number> = {}): string {
  const m = MSG[key];
  const s = m ? m[locale] : key;
  return s.replace(/\{(\w+)\}/g, (_, k: string) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
}

/** Game preset texts in the current language. */
export function presetText(p: GamePreset): { title: string; hint: string; group: string; archiveLabel?: string; motionLabel?: string } {
  const en = locale === 'en' ? EN.presets[p.id] : undefined;
  return {
    title: en?.title ?? p.title,
    hint: en?.hint ?? p.hint ?? '',
    group: locale === 'en' ? EN.groups[p.group] ?? p.group : p.group,
    archiveLabel: en?.archiveLabel ?? p.ui?.archiveLabel,
    motionLabel: en?.motionLabel ?? p.ui?.motionLabel,
  };
}

export function engineTitle(e: EnginePlugin | undefined, id = ''): string {
  if (!e) return id;
  return (locale === 'en' && e.i18n?.en?.title) || e.title;
}

/** Name, description and field labels of an export option in the current language. */
export function exporterText(x: ExporterPlugin): { title: string; description: string; field(f: ExportField): { label: string; hint?: string; placeholder?: string } } {
  const en = locale === 'en' ? EN.exporters[x.id] : undefined;
  return {
    title: en?.title ?? x.title,
    description: en?.description ?? x.description,
    field: (f) => { const e = en?.fields?.[f.id]; return { label: e?.label ?? f.label, hint: e?.hint ?? f.hint, placeholder: e?.placeholder ?? f.placeholder }; },
  };
}
