const DAY = 86400000;
const seasonsId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const fail = () => { throw new Error("INVALID_EDITORIAL_CALENDAR"); };
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const day = (y, m, d) => Date.UTC(y, m - 1, d) / DAY;

function parseDate(value, year) {
  const match = typeof value === "string" && (year ? /^(\d{2})-(\d{2})$/ : /^(\d{4})-(\d{2})-(\d{2})$/).exec(value);
  if (!match) return fail();
  const [y, m, d] = (year ? [year, ...match.slice(1)] : match.slice(1)).map(Number);
  if (!integer(y, 1000, 9999) || !integer(m, 1, 12) || !integer(d, 1, 31)
    || new Date(day(y, m, d) * DAY).getUTCDate() !== d) return fail();
  return [y, m, d];
}

const weekday = (date) => new Date(date * DAY).getUTCDay();

function easter(year) {
  // Gregorian computus published by the US Naval Observatory.
  const c = Math.floor(year / 100);
  const n = year % 19;
  const k = Math.floor((c - 17) / 25);
  let i = (c - Math.floor(c / 4) - Math.floor((c - k) / 3) + 19 * n + 15) % 30;
  i -= Math.floor(i / 28) * (1 - Math.floor(i / 28) * Math.floor(29 / (i + 1)) * Math.floor((21 - n) / 11));
  const j = (year + Math.floor(year / 4) + i + 2 - c + Math.floor(c / 4)) % 7;
  const l = i - j;
  const month = 3 + Math.floor((l + 40) / 44);
  return day(year, month, l + 28 - 31 * Math.floor(month / 4));
}

function anchor(rule, year) {
  if (rule.tipo === "pascua-gregoriana") return easter(year);
  const first = day(year, rule.mes, 1);
  const occurrence = first + (rule.diaSemana - weekday(first) + 7) % 7 + 7 * (rule.ordinal - 1);
  return occurrence < day(year, rule.mes + 1, 1) ? occurrence : null;
}

function compileWindow(rule) {
  if (rule?.tipo === "fija") {
    const [, m1, d1] = parseDate(rule.inicio, 2001);
    const [, m2, d2] = parseDate(rule.finExclusivo, 2001);
    if (rule.inicio === rule.finExclusivo) return fail();
    const crossYear = rule.inicio > rule.finExclusivo;
    return (date, year) => [year - 1, year].some((y) =>
      date >= day(y, m1, d1) && date < day(y + Number(crossYear), m2, d2));
  }
  if (rule?.tipo === "fechas-por-anio") {
    if (!Array.isArray(rule.ventanas) || !rule.ventanas.length) return fail();
    const windows = rule.ventanas.map(({ inicio, finExclusivo } = {}) => {
      const start = day(...parseDate(inicio));
      const end = day(...parseDate(finExclusivo));
      if (end <= start) return fail();
      return [start, end];
    });
    return (date) => windows.some(([start, end]) => date >= start && date < end);
  }
  if (rule?.tipo === "dia-semana-ordinal") {
    if (!integer(rule.mes, 1, 12) || !integer(rule.diaSemana, 0, 6) || !integer(rule.ordinal, 1, 5)) return fail();
  } else if (rule?.tipo !== "pascua-gregoriana") {
    return fail();
  }
  const { inicioDias, finExclusivoDias } = rule;
  if (!integer(inicioDias, -366, 366) || !integer(finExclusivoDias, -366, 366)
    || finExclusivoDias <= inicioDias || finExclusivoDias - inicioDias > 365) return fail();
  return (date, year) => [year - 2, year - 1, year, year + 1, year + 2].some((y) => {
    const pivot = anchor(rule, y);
    return pivot !== null && date >= pivot + inicioDias && date < pivot + finExclusivoDias;
  });
}

export const GENERAL = "generales";
export const CALENDAR_KEY = "publicacion/calendario.json";
export const validSeason = (id) => typeof id === "string" && id.length <= 63 && seasonsId.test(id);

export function compileCalendar(calendar) {
  if (calendar?.schemaVersion !== 1 || typeof calendar.zonaHoraria !== "string"
    || !Array.isArray(calendar.temporadas)) return fail();
  const { pesoEstacional = 1.5 } = calendar;
  if (!Number.isFinite(pesoEstacional) || pesoEstacional <= 0) return fail();
  let format;
  try {
    // Explicit civil dates keep day offsets independent of DST and the runtime time zone.
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: calendar.zonaHoraria, calendar: "gregory", year: "numeric", month: "numeric", day: "numeric"
    });
  } catch {
    return fail();
  }
  const seasons = new Map();
  for (const item of calendar.temporadas) {
    if (!validSeason(item?.id) || item.id === GENERAL || seasons.has(item.id)) return fail();
    seasons.set(item.id, compileWindow(item.regla));
  }
  return {
    pesoEstacional,
    has: (id) => id === GENERAL || seasons.has(id),
    activeAt(instant) {
      const parts = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
      const date = day(parts.year, parts.month, parts.day);
      return [GENERAL, ...[...seasons].filter(([, inWindow]) => inWindow(date, parts.year)).map(([id]) => id)];
    }
  };
}
