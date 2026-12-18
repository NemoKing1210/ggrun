"use client";

import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { usePlayerTimeZone } from "@/lib/shared/ui/use-player-time-zone";

export function PlayerTime({ at, until, template, className, year }: {
  at: string;
  until?: string | null;
  template?: string;
  year?: boolean;
  className?: string;
}) {
  const { locale } = useI18n();
  const timeZone = usePlayerTimeZone();
  const formatter = new Intl.DateTimeFormat(locale, {
    day: "numeric", month: "short", year: year ? "numeric" : undefined, hour: "2-digit", minute: "2-digit", timeZone,
  });
  const start = new Date(at);
  const date = until && Date.parse(until) > start.getTime()
    ? formatter.formatRange(start, new Date(until))
    : formatter.format(start);
  return (
    <time dateTime={at} className={className} title={timeZone}>
      {template ? format(template, { date }) : date}
    </time>
  );
}
