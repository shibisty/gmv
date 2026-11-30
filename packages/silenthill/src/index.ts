// Silent Hill (Konami, PlayStation, 1999): the game straight from its CD image (.bin/.cue, .iso): the data archive
// SILENT. indexed by the table in the executable; characters (.ILM with .ANM skeletons and animations, .TIM textures).
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { EN } from './i18n';

export const silentHillEngine: EnginePlugin = defineEngine({
  id: 'silenthill',
  title: 'Silent Hill (PlayStation)',
  i18n: { en: EN },
  archives: [
    {
      // SILENT. (no extension) inside the disc image; the table comes from the executable passed along (companion)
      id: 'sh1-silent', title: 'Silent Hill: архив SILENT. (таблица файлов из SLUS_007.07)', engine: 'silenthill', extensions: [''],
      companionNames: /^s[lc][a-z]{2}[_-]\d{3}\.\d{2}(;1)?$/i,
      sniff: (_h, name) => (/^silent\.?$/i.test(name.replace(/^.*[\\/]/, '')) ? 1 : 0),
      openFromFolder: (_h, name) => /^silent\.?$/i.test(name.replace(/^.*[\\/]/, '')),
      open: async (file, siblings) => (await import('./fs')).openSilent(file, siblings),
    },
  ],
  codecs: [{ id: 'sh1-tim', extensions: ['tim'], decode: async (buf) => { const t = await import('./tim'); return t.decodeTim(t.parseTim(new Uint8Array(buf))); } }],
  formats: [
    {
      id: 'sh1-ilm', title: 'Silent Hill (PS1): персонаж ILM со скелетом и анимацией ANM', engine: 'silenthill', extensions: ['ilm'], status: 'beta',
      sniff: (h) => (h[0] === 0x30 && h[1] === 6 ? 1 : 0),
      load: async (main) => (await import('./chara')).loadIlm(main),
    },
    {
      id: 'sh1-map', title: 'Silent Hill (PS1): карта — чанк IPD или вся карта (.sh1map: все чанки с общими моделями _GLB.PLM)', engine: 'silenthill', extensions: ['ipd', 'sh1map'], status: 'beta',
      sniff: (h) => (h[0] === 20 || (h[0] === 0x53 && h[1] === 0x48 && h[2] === 0x31) ? 1 : 0),
      load: async (main) => (await import('./ipd')).loadIpd(main),
    },
    {
      id: 'sh1-plm', title: 'Silent Hill (PS1): общие модели карты или предметов (PLM)', engine: 'silenthill', extensions: ['plm'], status: 'beta',
      sniff: (h) => (h[0] === 0x30 && h[1] === 6 ? 1 : 0),
      load: async (main) => (await import('./ipd')).loadPlm(main),
    },
  ],
  games: [
    { id: 'silent-hill-1', group: 'Игры', title: 'Silent Hill (PlayStation, 1999) — прямо из образа диска', engine: 'silenthill', formats: ['sh1-ilm', 'sh1-map', 'sh1-plm'], status: 'beta', markers: ['SILENT', 'SLUS_007.07'],
      ui: { archives: true, archiveExts: ['bin', 'img', 'iso'], archiveLabel: 'Открыть образ диска (.bin / .img / .iso)…' },
      hint: 'Откройте образ диска PlayStation (.bin от .cue, .img или .iso) через «Открыть образ…»: файловая система ISO 9660 читается прямо из образа, архив SILENT. подключится сам — таблица его файлов берётся из исполняемого файла SLUS_007.07. Персонажи и монстры — CHARA/*.ilm: части модели по костям, текстура CHARA/<имя>.tim (палитра на каждый полигон), скелет и анимация ANIM/<имя>.anm (Гарри — ANIM/HB_BASE.anm); кадры анимации идут одной дорожкой — игра нарезает их на клипы таблицами своего кода.' },
  ],
});
