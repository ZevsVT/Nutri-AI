const dayMs = 86_400_000;

export function calendarDate(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const fields = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${fields.year}-${fields.month}-${fields.day}`;
}

export function calendarWeek(ending: Date, timeZone: string) {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(ending.getTime() - (6 - index) * dayMs);
    return {
      date: day.toISOString().slice(0, 10),
      ...calendarDayRange(day, timeZone),
    };
  });
}

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function calendarDayRange(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    calendar: "iso8601",
    era: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const midnightUtc = new Date(date);
  midnightUtc.setUTCHours(0, 0, 0, 0);

  function startOfDay(utcMidnight: number): Date {
    const utcDay = new Date(utcMidnight);
    const day =
      utcDay.getUTCFullYear() * 10_000 +
      (utcDay.getUTCMonth() + 1) * 100 +
      utcDay.getUTCDate();
    let first = utcMidnight - dayMs;
    let last = utcMidnight + dayMs;
    // Find the first instant on or after the requested calendar day, even when
    // midnight is skipped or repeated by a timezone transition.
    while (first < last) {
      const midpoint = first + Math.floor((last - first) / 2);
      const parts = Object.fromEntries(
        formatter
          .formatToParts(midpoint)
          .map(({ type, value }) => [type, value]),
      );
      const year =
        parts.era === "BC" ? 1 - Number(parts.year) : Number(parts.year);
      const localDay =
        year * 10_000 + Number(parts.month) * 100 + Number(parts.day);
      if (localDay < day) first = midpoint + 1;
      else last = midpoint;
    }
    return new Date(first);
  }

  return {
    from: startOfDay(midnightUtc.getTime()),
    to: startOfDay(midnightUtc.getTime() + dayMs),
  };
}
