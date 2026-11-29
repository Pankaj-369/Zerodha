// US stock market hours: Monday-Friday, 9:30 AM to 4:00 PM New York time.
// Exchange holidays are not included.
//
// Demo switch: set SIMULATE_MARKET_OPEN=true to treat the market as always open,
// so orders can fill at any hour (handy when testing from India, where US hours
// are 7 PM - 1:30 AM).

const OPEN_MIN = 9 * 60 + 30;
const CLOSE_MIN = 16 * 60;

function nyParts(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  return {
    weekday: parts.weekday,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

const isWeekday = (weekday) => !["Sat", "Sun"].includes(weekday);

function isMarketOpen(now = new Date()) {
  if (process.env.SIMULATE_MARKET_OPEN === "true") return true;
  const { weekday, minutes } = nyParts(now);
  return isWeekday(weekday) && minutes >= OPEN_MIN && minutes < CLOSE_MIN;
}

// When a DAY order placed at `from` expires: the next 4:00 PM New York close
// on a weekday (today's close if the market hasn't closed yet).
function nextMarketClose(from = new Date()) {
  // Walk forward in 15-minute steps until we're at 4:00 PM NY on a weekday.
  // At most ~4 days of steps, so this is cheap and handles daylight saving.
  const step = 15 * 60 * 1000;
  let t = new Date(Math.ceil(from.getTime() / step) * step);
  for (let i = 0; i < 4 * 24 * 4 + 8; i++) {
    const { weekday, minutes } = nyParts(t);
    if (isWeekday(weekday) && minutes === CLOSE_MIN && t > from) return t;
    t = new Date(t.getTime() + step);
  }
  return new Date(from.getTime() + 24 * 60 * 60 * 1000);
}

function marketStatus(now = new Date()) {
  const open = isMarketOpen(now);
  return {
    open,
    simulated: process.env.SIMULATE_MARKET_OPEN === "true",
    label: open ? "Market open" : "Market closed",
  };
}

module.exports = { isMarketOpen, nextMarketClose, marketStatus };
