// src/utils/timeEngine.ts

import { prayerTimes2026, fallbackTimes } from "../data/prayerTimes2026";
import { DUA_ARCHIVE } from "../data/duaArchive";

export type VakitKey =
  | "sabah"
  | "gunes"
  | "ogle"
  | "ikindi"
  | "aksam"
  | "yatsi";

export type Phase =
  | "normal"
  | "ezan"
  | "kamet_countdown"
  | "kamet_alert"
  | "blackout"
  | "dark";

export interface TodayTimes {
  sabah: string;
  gunes: string;
  ogle: string;
  ogleTakvim: string;
  ikindi: string;
  aksam: string;
  yatsi: string;
  sabahKamet: string;
}

export interface FlowState {
  phase: Phase;
  currentVakit: VakitKey | null;
  nextVakit: VakitKey | null;
  nextVakitTime: string;
  countdownSeconds: number;
  ezanElapsed: number;
  blackoutRemaining: number;
  activeEzanVakit: VakitKey | null;
  kametCountdown: number;
  kametAlertActive: boolean;
}

export interface BayramItem {
  ad_tr: string;
  ad_de: string;
  tarih: string;
  tarih2: string;
  saat?: string;
}

export interface RuntimeSettings {
  sabahKamet: string;
  kametSureleri: {
    ogle: number;
    ikindi: number;
    aksam: number;
    yatsi: number;
    cuma: number;
  };
  blackoutSuresi: number;
  cuma: {
    ezan: string;
    kamet: string;
  };
  bayramlar: BayramItem[];
}

export const SETTINGS: RuntimeSettings = {
  sabahKamet: "05:15",
  kametSureleri: {
    ogle: 9,
    ikindi: 8,
    aksam: 2,
    yatsi: 8,
    cuma: 20,
  },
  blackoutSuresi: 600,
  cuma: {
    ezan: "13:10",
    kamet: "13:30",
  },
  bayramlar: [
    {
      ad_tr: "Ramazan Bayramı",
      ad_de: "Bayram",
      tarih: "2026-03-20",
      tarih2: "2026-03-22",
      saat: "06:30",
    },
    {
      ad_tr: "Kurban Bayramı",
      ad_de: "Opferfest",
      tarih: "2026-05-27",
      tarih2: "2026-05-30",
      saat: "05:40",
    },
  ],
};

let _sabahKametSaati = SETTINGS.sabahKamet;
let _bayramSaatleri: Record<string, string> = {};

export function applyRuntimeSettings(next: Partial<RuntimeSettings>) {
  if (typeof next.sabahKamet === "string" && next.sabahKamet.trim()) {
    SETTINGS.sabahKamet = next.sabahKamet;
    _sabahKametSaati = next.sabahKamet;
  }

  if (next.kametSureleri) {
    SETTINGS.kametSureleri = {
      ...SETTINGS.kametSureleri,
      ...next.kametSureleri,
    };
  }

  if (
    typeof next.blackoutSuresi === "number" &&
    !Number.isNaN(next.blackoutSuresi)
  ) {
    SETTINGS.blackoutSuresi = next.blackoutSuresi;
  }

  if (next.cuma) {
    SETTINGS.cuma = {
      ...SETTINGS.cuma,
      ...next.cuma,
    };
  }

  if (Array.isArray(next.bayramlar)) {
    SETTINGS.bayramlar = next.bayramlar.map((b) => ({ ...b }));
  }
}

export function getSabahKametSaati(): string {
  return _sabahKametSaati;
}

export function setSabahKametSaati(val: string) {
  _sabahKametSaati = val;
  if (val && val.trim()) {
    SETTINGS.sabahKamet = val;
  }
}

export function setBayramSaatleri(values: Record<string, string>) {
  _bayramSaatleri = { ...values };
}

export function timeToDate(timeStr: string, baseDate: Date): Date {
  const [h, m] = timeStr.split(":").map(Number);
  const d = new Date(baseDate);
  d.setHours(h, m, 0, 0);
  return d;
}

export function diffSeconds(a: Date, b: Date): number {
  return Math.floor((b.getTime() - a.getTime()) / 1000);
}

export function addMinutes(timeStr: string, mins: number): string {
  const [h, m] = timeStr.split(":").map(Number);
  const total = h * 60 + m + mins;
  const nh = Math.floor(total / 60) % 24;
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

export function isWinterTime(date: Date): boolean {
  const year = date.getFullYear();

  const mar31 = new Date(year, 2, 31);
  const marLastSun = new Date(mar31);
  marLastSun.setDate(
    31 - ((mar31.getDay() + 7) % 7 === 0 ? 0 : mar31.getDay())
  );
  marLastSun.setHours(2, 0, 0, 0);

  const oct31 = new Date(year, 9, 31);
  const octLastSun = new Date(oct31);
  octLastSun.setDate(
    31 - ((oct31.getDay() + 7) % 7 === 0 ? 0 : oct31.getDay())
  );
  octLastSun.setHours(3, 0, 0, 0);

  return date >= octLastSun || date < marLastSun;
}

export function isCumaGunu(date: Date): boolean {
  return date.getDay() === 5;
}

export function resolveOgleTime(takvimOgle: string, now: Date): string {
  const day = now.getDay();
  const winter = isWinterTime(now);
  const month = now.getMonth() + 1;
  const isPztPer = day >= 1 && day <= 4;
  const isWeekend = day === 0 || day === 6;

  // Hafta sonu (Cumartesi/Pazar) öğle namazı, hesaplanan (takvim) vakit
  // 13:00'ün altına düştüğü andan itibaren (Eylül başı civarı) yaz saati
  // tekrar başlayana kadar (vakit tekrar 13:00'ü geçtiğinde) otomatik
  // olarak 13:00'e sabitlenir. Sabit bir tarihe bağlı değil, o günün
  // gerçek hesaplanan vaktine bakar.
  if (isWeekend && takvimOgle < "13:00") return "13:00";

  // Pazartesi-Perşembe 12:00 sabitlemesi sadece kış saati uygulamasında
  // (Ekim ve sonrası) geçerli. 28 Aralık'tan itibaren takvimdeki gerçek öğle
  // vakti 12:00'yi geçtiği için sabitleme biter ve takvim vakti gösterilir.
  const ogleSabitlemeBitti = month === 12 && now.getDate() >= 28;
  if (winter && month >= 10 && !ogleSabitlemeBitti && isPztPer) {
    return "12:00";
  }

  return takvimOgle;
}

export function showWeekendOgleMsg(now: Date, takvimOgle: string): boolean {
  const day = now.getDay();
  const isWeekend = day === 0 || day === 6;
  // Mesaj, 13:00 sabitlemesi fiilen uygulandığı günlerde (yani takvimOgle
  // gerçekten 13:00'ün altındayken) gösterilir — resolveOgleTime ile aynı koşul.
  return isWeekend && takvimOgle < "13:00";
}

// API'den gelen vakitler (App.tsx tarafından set edilir)
let _apiPrayerTimes: Record<string, {
  sabah: string; gunes: string; ogle: string;
  ikindi: string; aksam: string; yatsi: string;
}> = {};

export function setApiPrayerTimes(times: typeof _apiPrayerTimes) {
  _apiPrayerTimes = times;
}

export function getTodayTimes(date: Date = new Date()): TodayTimes {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const key = `${yyyy}-${mm}-${dd}`;

  // Önce API'den gelen vakitlere bak
  const apiDay = _apiPrayerTimes[key];
  let times: { sabah: string; gunes: string; ogle: string; ikindi: string; aksam: string; yatsi: string; };

  if (apiDay && apiDay.sabah) {
    times = apiDay;
  } else {
    // API yoksa statik veriye düş
    const found = prayerTimes2026.find((r) => r.t === key);
    times = found
      ? { sabah: found.i, gunes: found.g, ogle: found.o, ikindi: found.k, aksam: found.a, yatsi: found.y }
      : fallbackTimes;
  }

  const ogleResolved = resolveOgleTime(times.ogle, date);

  return {
    sabah: times.sabah,
    gunes: times.gunes,
    ogle: ogleResolved,
    ogleTakvim: times.ogle,
    ikindi: times.ikindi,
    aksam: times.aksam,
    yatsi: times.yatsi,
    sabahKamet: getSabahKametSaati(),
  };
}

export function getKametTime(vakit: VakitKey, ezanTime: string): string | null {
  if (vakit === "gunes") return null;
  if (vakit === "sabah") return getSabahKametSaati();

  const kametDk =
    SETTINGS.kametSureleri[vakit as keyof typeof SETTINGS.kametSureleri];

  if (kametDk === undefined) return null;

  return addMinutes(ezanTime, kametDk);
}

export function getBayramVisibility(now: Date): {
  visible: boolean;
  bayram?: BayramItem;
  saat?: string;
} {
  for (const b of SETTINGS.bayramlar) {
    const bayramStart = new Date(b.tarih + "T00:00:00");
    const bayramEnd = new Date(b.tarih2 + "T11:00:00");
    const showStart = new Date(bayramStart);
    showStart.setDate(showStart.getDate() - 7);

    if (now >= showStart && now < bayramEnd) {
      const saat = _bayramSaatleri[b.tarih] || b.saat || "09:00";
      return { visible: true, bayram: b, saat };
    }
  }

  return { visible: false };
}

export function getDailyDua(date: Date) {
  const index = date.getDate() % DUA_ARCHIVE.length;
  return DUA_ARCHIVE[index];
}

export function computeFlow(now: Date, times: TodayTimes): FlowState {
  const vakit_order: VakitKey[] = [
    "sabah",
    "gunes",
    "ogle",
    "ikindi",
    "aksam",
    "yatsi",
  ];

  const isCuma = isCumaGunu(now);
  const cumaEzan = SETTINGS.cuma.ezan;
  const cumaKamet = SETTINGS.cuma.kamet;

  const timeMap: Record<VakitKey, string> = {
    sabah: times.sabah,
    gunes: times.gunes,
    ogle: isCuma ? cumaEzan : times.ogle,
    ikindi: times.ikindi,
    aksam: times.aksam,
    yatsi: times.yatsi,
  };

  let current: VakitKey | null = null;
  let next: VakitKey | null = null;
  let nextTime = "";

  for (const vakit of vakit_order) {
    const vakitDate = timeToDate(timeMap[vakit], now);
    if (now >= vakitDate) {
      current = vakit;
    } else {
      next = vakit;
      nextTime = timeMap[vakit];
      break;
    }
  }

  // nextBaseDate: nextTime string'inin hangi takvim gününe ait olduğunu belirtir.
  // Normalde "now" ile aynı gün, ama gece yarısını geçip bir sonraki vakit
  // YARININ sabah vakti olduğunda, "tomorrow" kullanılmalı — aksi halde
  // timeToDate() saati bugüne uygular ve geçmişte kalmış (negatif) bir tarih
  // üretir, bu da geri sayacın 00:00:00'da takılı kalmasına yol açardı.
  let nextBaseDate: Date = now;

  if (!next) {
    next = "sabah";
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowTimes = getTodayTimes(tomorrow);
    nextTime = tomorrowTimes.sabah;
    nextBaseDate = tomorrow;
  }

  const ezanVakitler: VakitKey[] = ["sabah", "ogle", "ikindi", "aksam", "yatsi"];

  // Yatsı'nın blackout bitiş anını döngü dışında da kullanabilmek için saklıyoruz
  // (gece yarısını geçen "sabah kametine kadar karart" penceresi için gerekli).
  let yatsiBlackoutEnd: Date | null = null;

  for (const vakit of ezanVakitler) {
    const ezanStr = timeMap[vakit];
    const ezanDate = timeToDate(ezanStr, now);

    let kametStr: string | null;
    if (isCuma && vakit === "ogle") {
      kametStr = cumaKamet;
    } else {
      kametStr = getKametTime(vakit, ezanStr);
    }

    if (!kametStr) continue;

    const kametDate = timeToDate(kametStr, now);
    const kametAlertEnd = new Date(kametDate.getTime() + 60 * 1000);
    const blackoutEnd = new Date(
      kametAlertEnd.getTime() + SETTINGS.blackoutSuresi * 1000
    );

    if (vakit === "yatsi") {
      yatsiBlackoutEnd = blackoutEnd;
    }

    const secSinceEzan = diffSeconds(ezanDate, now);

    if (secSinceEzan >= 0 && secSinceEzan < 60) {
      return {
        phase: "ezan",
        currentVakit: vakit,
        nextVakit: next,
        nextVakitTime: nextTime,
        countdownSeconds: 0,
        ezanElapsed: secSinceEzan,
        blackoutRemaining: 0,
        activeEzanVakit: vakit,
        kametCountdown: 0,
        kametAlertActive: false,
      };
    }

    if (now >= ezanDate && secSinceEzan >= 60 && now < kametDate) {
      return {
        phase: "kamet_countdown",
        currentVakit: vakit,
        nextVakit: next,
        nextVakitTime: nextTime,
        countdownSeconds: 0,
        ezanElapsed: secSinceEzan,
        blackoutRemaining: 0,
        activeEzanVakit: vakit,
        kametCountdown: diffSeconds(now, kametDate),
        kametAlertActive: false,
      };
    }

    if (now >= kametDate && now < kametAlertEnd) {
      return {
        phase: "kamet_alert",
        currentVakit: vakit,
        nextVakit: next,
        nextVakitTime: nextTime,
        countdownSeconds: 0,
        ezanElapsed: secSinceEzan,
        blackoutRemaining: 0,
        activeEzanVakit: vakit,
        kametCountdown: 0,
        kametAlertActive: true,
      };
    }

    if (now >= kametAlertEnd && now < blackoutEnd) {
      return {
        phase: "blackout",
        currentVakit: vakit,
        nextVakit: next,
        nextVakitTime: nextTime,
        countdownSeconds: 0,
        ezanElapsed: secSinceEzan,
        blackoutRemaining: diffSeconds(now, blackoutEnd),
        activeEzanVakit: vakit,
        kametCountdown: 0,
        kametAlertActive: false,
      };
    }
  }

  // Pencere A: Yatsı'nın blackout'u bittikten 5 dakika sonra, sabah ezanına
  // yarım saat kalana kadar ekranı tamamen karart. (5 dakikalık aralıkta ekran
  // normal görünür kalır, namazdan çıkanlar sabah kametini görebilsin diye.)
  if (current === "yatsi" && next === "sabah" && yatsiBlackoutEnd) {
    const darkStartA = new Date(yatsiBlackoutEnd.getTime() + 5 * 60 * 1000);
    const darkEndA = new Date(
      timeToDate(nextTime, nextBaseDate).getTime() - 30 * 60 * 1000
    );
    if (now >= darkStartA && now < darkEndA) {
      return {
        phase: "dark",
        currentVakit: current,
        nextVakit: next,
        nextVakitTime: nextTime,
        countdownSeconds: 0,
        ezanElapsed: 0,
        blackoutRemaining: 0,
        activeEzanVakit: null,
        kametCountdown: 0,
        kametAlertActive: false,
      };
    }
  }

  // Pencere B: Güneş vaktinden itibaren, öğle ezanına 1 saat kalana kadar
  // ekranı tamamen karart (bekleme süresi uzun olduğu için).
  if (current === "gunes") {
    const gunesDate = timeToDate(timeMap.gunes, now);
    const ogleDate = timeToDate(timeMap.ogle, now);
    const darkEndB = new Date(ogleDate.getTime() - 60 * 60 * 1000);
    if (now >= gunesDate && now < darkEndB) {
      return {
        phase: "dark",
        currentVakit: current,
        nextVakit: next,
        nextVakitTime: nextTime,
        countdownSeconds: 0,
        ezanElapsed: 0,
        blackoutRemaining: 0,
        activeEzanVakit: null,
        kametCountdown: 0,
        kametAlertActive: false,
      };
    }
  }

  const countdown = next
    ? diffSeconds(now, timeToDate(nextTime, nextBaseDate))
    : 0;

  return {
    phase: "normal",
    currentVakit: current,
    nextVakit: next,
    nextVakitTime: nextTime,
    countdownSeconds: Math.max(0, countdown),
    ezanElapsed: 0,
    blackoutRemaining: 0,
    activeEzanVakit: null,
    kametCountdown: 0,
    kametAlertActive: false,
  };
}