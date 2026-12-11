export function bytes(n: number | null | undefined, digits = 1): string {
  if (n == null) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i >= 3 ? digits : 0)} ${units[i]}`;
}

export function rate(n: number | null | undefined): string {
  return n == null ? "—" : `${bytes(n)}/s`;
}

export function pct(n: number | null | undefined): string {
  return n == null ? "—" : `${Math.round(n)}%`;
}

export function duration(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export function todayIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** "14:30" → "02:30 PM" (12h) or unchanged (24h). */
export function clockTime(hhmm: string | null, format: "12h" | "24h"): string {
  if (!hhmm) return "";
  if (format === "24h") return hhmm;
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function greeting(date: Date, lang: "en" | "bn"): string {
  const h = date.getHours();
  if (lang === "bn") {
    if (h < 5) return "শুভ রাত্রি";
    if (h < 12) return "শুভ সকাল";
    if (h < 17) return "শুভ অপরাহ্ন";
    if (h < 20) return "শুভ সন্ধ্যা";
    return "শুভ রাত্রি";
  }
  if (h < 5) return "Good Night";
  if (h < 12) return "Good Morning";
  if (h < 17) return "Good Afternoon";
  if (h < 21) return "Good Evening";
  return "Good Night";
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "SX";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}
