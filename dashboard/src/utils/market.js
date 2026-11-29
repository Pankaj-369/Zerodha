// US stock market hours: Monday-Friday, 9:30 AM to 4:00 PM New York time.
// (Exchange holidays are not included.)
export function marketStatus(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "short",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const weekday = !["Sat", "Sun"].includes(parts.weekday);
  const open = weekday && minutes >= 9 * 60 + 30 && minutes < 16 * 60;
  return { open, label: open ? "Market open" : "Market closed" };
}
