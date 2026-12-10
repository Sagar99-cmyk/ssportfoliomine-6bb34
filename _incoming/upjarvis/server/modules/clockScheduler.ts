import fs from "fs";
import path from "path";
import { ScheduledTaskItem } from "../types.ts";

export class ClockScheduler {
  private readonly storePath: string;
  private tasks: ScheduledTaskItem[] = [];

  constructor(dataDir = path.resolve(process.cwd(), "data")) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.storePath = path.resolve(dataDir, "jarvis_schedule.json");
    if (!this.storePath.startsWith(dataDir + path.sep)) {
      throw new Error("Invalid schedule storage path.");
    }
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(this.storePath)) {
        const raw = fs.readFileSync(this.storePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.tasks = parsed as ScheduledTaskItem[];
        }
      }
    } catch {
      this.tasks = [];
    }
  }

  private persist(): void {
    try {
      fs.writeFileSync(
        this.storePath,
        JSON.stringify(this.tasks.slice(-100), null, 2),
        "utf-8"
      );
    } catch {
      // Non-fatal persistence error
    }
  }

  resolveTimezone(timezone?: string): string {
    if (!timezone) return "UTC";
    try {
      Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date());
      return timezone;
    } catch {
      return "UTC";
    }
  }

  getTimeContext(lang: "en" | "fr", timezone?: string) {
    const locale = lang === "fr" ? "fr-FR" : "en-US";
    const now = new Date();
    const tz = this.resolveTimezone(timezone);

    const time = new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: tz,
    }).format(now);

    const date = new Intl.DateTimeFormat(locale, {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: tz,
    }).format(now);

    const hour = Number(
      new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        hour12: false,
        timeZone: tz,
      }).format(now)
    );

    return {
      iso: now.toISOString(),
      time,
      date,
      timezone: tz,
      hour,
    };
  }

  scheduleFromText(
    rawText: string,
    lang: "en" | "fr",
    timezone?: string,
    explicitTitle?: string,
    explicitOffsetMinutes?: number
  ): ScheduledTaskItem {
    const now = new Date();
    const tz = this.resolveTimezone(timezone);
    const low = rawText.toLowerCase();

    let offsetMs =
      typeof explicitOffsetMinutes === "number" && explicitOffsetMinutes > 0
        ? explicitOffsetMinutes * 60_000
        : 15 * 60_000;

    const minMatch = low.match(/(?:in|dans)\s+(\d+)\s*(?:min|minute|minutes)\b/i);
    const hrMatch = low.match(/(?:in|dans)\s+(\d+)\s*(?:hr|hrs|hour|hours|heure|heures)\b/i);
    const clockMatch = low.match(/(?:at|à)\s+(\d{1,2})(?::|h)(\d{2})?\b/i);

    if (minMatch) {
      offsetMs = Math.max(1, Number(minMatch[1])) * 60_000;
    } else if (hrMatch) {
      offsetMs = Math.max(1, Number(hrMatch[1])) * 3_600_000;
    } else if (clockMatch) {
      const targetHour = Math.min(23, Math.max(0, Number(clockMatch[1])));
      const targetMinute = Math.min(59, Math.max(0, Number(clockMatch[2] ?? "0")));
      const candidate = new Date(now);
      candidate.setHours(targetHour, targetMinute, 0, 0);
      if (candidate.getTime() <= now.getTime() || /\b(tomorrow|demain)\b/i.test(low)) {
        candidate.setDate(candidate.getDate() + 1);
      }
      offsetMs = Math.max(60_000, candidate.getTime() - now.getTime());
    }

    const due = new Date(now.getTime() + offsetMs);
    const locale = lang === "fr" ? "fr-FR" : "en-US";
    const dueLocalLabel = new Intl.DateTimeFormat(locale, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: tz,
    }).format(due);

    const cleanedTitle =
      explicitTitle?.trim() ||
      rawText
        .replace(/^(hey\s+)?jarvis[,:\s]*/i, "")
        .replace(/\b(remind me to|remind me|schedule|set a reminder to|set a reminder|rappelle-moi de|rappelle-moi|planifie)\b/gi, "")
        .replace(/\b(in \d+ (?:min|minute|minutes|hour|hours|hr)|dans \d+ (?:min|minute|minutes|heure|heures)|tomorrow|demain)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim() ||
      (lang === "fr" ? "Rappel planifié" : "Scheduled Reminder");

    const item: ScheduledTaskItem = {
      id: `sched-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: cleanedTitle.slice(0, 120),
      dueAtIso: due.toISOString(),
      dueLocalLabel,
      timezone: tz,
      language: lang,
      status: "scheduled",
      createdAt: now.toISOString(),
    };

    this.tasks.push(item);
    this.persist();
    return item;
  }

  listTasks(): ScheduledTaskItem[] {
    return [...this.tasks].reverse();
  }

  updateStatus(id: string, status: "completed" | "cancelled"): ScheduledTaskItem | null {
    const item = this.tasks.find((t) => t.id === id);
    if (!item) return null;
    item.status = status;
    this.persist();
    return item;
  }
}
