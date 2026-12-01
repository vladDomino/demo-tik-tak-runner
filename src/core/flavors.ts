/** Шесть вкусов драже. Порядок важен: индекс вкуса хранится в результатах. */
export interface Flavor {
  id: string;
  /** Подпись на пачке. */
  label: string;
  /** Цвет драже: основной, блик, тень. */
  c: string;
  hi: string;
  lo: string;
  /** Цвета пачки: фон и лента с названием. */
  pack: string;
  band: string;
  bandText: string;
}

export const FLAVORS: Flavor[] = [
  { id: 'mint', label: 'МЯТА', c: '#f2f4f0', hi: '#ffffff', lo: '#c3cdc6', pack: '#d6f1dc', band: '#ffffff', bandText: '#16733a' },
  { id: 'orange', label: 'АПЕЛЬСИН', c: '#ff8a1f', hi: '#ffc27e', lo: '#d35f0a', pack: '#ffe0bd', band: '#ff8a1f', bandText: '#ffffff' },
  { id: 'strawberry', label: 'КЛУБНИЧНЫЙ МИКС', c: '#f2709c', hi: '#ffb6cc', lo: '#c94676', pack: '#ffd9e5', band: '#e2234f', bandText: '#ffffff' },
  { id: 'berry', label: 'ЯГОДНЫЙ МИКС', c: '#9447d8', hi: '#c592f2', lo: '#62289f', pack: '#ead9fb', band: '#8a3fd0', bandText: '#ffffff' },
  { id: 'fruit', label: 'ФРУКТОВЫЙ МИКС', c: '#ffd23a', hi: '#fff09c', lo: '#d6a10c', pack: '#fff1b8', band: '#e8331f', bandText: '#ffffff' },
  { id: 'passion', label: 'МАРАКУЙЯ АНАНАС', c: '#5fc93b', hi: '#abec86', lo: '#2f9a1f', pack: '#dcf5c4', band: '#e2234f', bandText: '#ffffff' },
];

export const FLAVOR_COUNT = FLAVORS.length;
