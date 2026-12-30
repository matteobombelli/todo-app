import { useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import type { ExternalEvent } from "../../shared/agenda";
import { connectionName } from "../../shared/connections";
import { addDays, fromMinutes, hourLater, toMinutes } from "../../shared/dates";
import type { Item, List } from "../../shared/entities";
import type { Now } from "../../shared/items";
import { STD_COLOR } from "../../shared/palette";
import type { Occurrence } from "../../shared/recurrence";
import { paletteVar } from "../components/ColorPicker";
import { formatHour, formatShortWeekday, formatTime } from "../format";
import type { CalendarHandlers, CalendarTarget } from "./AgendaPanel";
import type { PeerEvent } from "./data";
import { placeBars, placeBlocks, type Span, type TimedSpan } from "./layout";

const HOUR_PX = 48;
const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** An event, a Save the Date entry or a connection's event as the grid draws it: a bar in the all-day row or a timed block. */
interface Entry extends Span, TimedSpan {
  key: string;
  title: string;
  color: string;
  hatched: boolean;
  target: CalendarTarget;
  /** What the connection whose event this is goes by. */
  owner?: string;
}

/** The 7-day and Day views: an all-day row, then an hourly grid of timed events and items. */
export function TimeGrid({
  start,
  days,
  now,
  occurrences,
  external,
  peerEvents,
  items,
  lists,
  handlers,
  onSelectDate,
  onSlot,
}: {
  start: string;
  days: number;
  now: Now;
  occurrences: Occurrence[];
  external: ExternalEvent[];
  peerEvents: PeerEvent[];
  items: Item[];
  lists: Readonly<Record<string, List>>;
  handlers: CalendarHandlers;
  onSelectDate: (date: string) => void;
  /** A tap on empty space in a day's column, at the half hour it falls in. */
  onSlot: (e: React.MouseEvent, date: string, time: string) => void;
}) {
  const dates = Array.from({ length: days }, (_, i) => addDays(start, i));
  const end = dates.at(-1)!;
  const scroller = useRef<HTMLDivElement>(null);
  const showsToday = now.date >= start && now.date <= end;

  const { bars, blocks } = useMemo(() => {
    const bars: Entry[] = [];
    const blocks: Entry[] = [];
    for (const o of occurrences) {
      (o.all_day ? bars : blocks).push({
        key: `${o.event_id}:${o.occurrence_date}`,
        title: o.title,
        color: paletteVar(o.color),
        hatched: false,
        start_date: o.start_date,
        start_time: o.start_time,
        end_date: o.end_date,
        end_time: o.end_time,
        target: { kind: "event", occurrence: o },
      });
    }
    for (const e of external) {
      const entry: Entry = {
        key: e.id,
        title: e.title,
        color: STD_COLOR,
        hatched: e.status === "proposed",
        start_date: e.start_date,
        start_time: e.start_time,
        end_date: e.end_date,
        end_time: e.end_time,
        target: { kind: "external", event: e },
      };
      if (e.start_time === null || e.start_date !== e.end_date) bars.push(entry);
      // Without a later end time on the same day, show it as an hour.
      else blocks.push({ ...entry, end_time: e.end_time && e.end_time > e.start_time ? e.end_time : hourLater(e.start_time) });
    }
    for (const e of peerEvents) {
      (e.all_day ? bars : blocks).push({
        key: e.id,
        title: e.title,
        color: paletteVar(e.owner.color),
        hatched: false,
        start_date: e.start_date,
        start_time: e.start_time,
        end_date: e.end_date,
        end_time: e.end_time,
        target: { kind: "peer", event: e },
        owner: connectionName(e.owner),
        peer: true,
      });
    }
    return { bars, blocks };
  }, [occurrences, external, peerEvents]);
  const open = (t: CalendarTarget) => {
    if (t.kind === "event") handlers.onEvent(t.occurrence);
    else if (t.kind === "external") handlers.onExternal(t.event);
    else if (t.kind === "peer") handlers.onPeer(t.event);
    else handlers.onItem(t.item);
  };

  const placedBars = placeBars(bars, start, days);
  const lanes = placedBars.reduce((n, b) => Math.max(n, b.lane + 1), 0);
  const due = items.filter((i) => i.due_date !== null && i.due_date >= start && i.due_date <= end);

  // Scrolls once per mount to the current time, or to 8:00 when today is not shown.
  useLayoutEffect(() => {
    const minutes = showsToday ? toMinutes(now.time) - 60 : 8 * 60;
    scroller.current?.scrollTo({ top: Math.max(0, (minutes / 60) * HOUR_PX) });
  }, []);

  return (
    <div className="tgrid" style={{ "--days": days, "--hour": `${HOUR_PX}px` } as React.CSSProperties}>
      <div className="tgrid__head">
        <span />
        {dates.map((d) => (
          <button
            key={d}
            type="button"
            className={`tgrid__dayhead${d === now.date ? " tgrid__dayhead--today" : ""}`}
            onClick={() => onSelectDate(d)}
          >
            <span className="tgrid__weekday">{formatShortWeekday(d)}</span>
            <span className="tgrid__num">{Number(d.slice(8))}</span>
          </button>
        ))}
      </div>

      <div className="tgrid__allday">
        <span className="tgrid__gutter-label">all-day</span>
        {placedBars.map(({ item, startCol, endCol, lane }) => (
          <button
            key={item.key}
            type="button"
            className={`tgrid__bar${item.hatched ? " hatched" : ""}${item.peer ? " peer-event" : ""}`}
            style={{ gridColumn: `${startCol + 2} / ${endCol + 3}`, gridRow: lane + 1, "--event": item.color } as CSSProperties}
            onClick={() => open(item.target)}
            onContextMenu={(e) => handlers.onMenu(e, item.target)}
          >
            {item.title}
            {item.owner && <span className="tgrid__owner"> {item.owner}</span>}
          </button>
        ))}
        {dates.map((d, i) => {
          const untimed = due.filter((item) => item.due_date === d && item.due_time === null);
          if (!untimed.length) return null;
          return (
            <div key={d} className="tgrid__items" style={{ gridColumn: i + 2, gridRow: lanes + 1 }}>
              {untimed.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`tgrid__item${item.completed_at !== null ? " tgrid__item--done" : ""}`}
                  style={{ borderColor: paletteVar(lists[item.list_id]?.color ?? "gray") }}
                  onClick={() => handlers.onItem(item)}
                  onContextMenu={(e) => handlers.onMenu(e, { kind: "item", item })}
                >
                  {item.title}
                </button>
              ))}
            </div>
          );
        })}
      </div>

      <div className="tgrid__scroll" ref={scroller}>
        <div className="tgrid__body">
          <div className="tgrid__hours" aria-hidden="true">
            {HOURS.map((h) => (
              <span key={h} className="tgrid__hour">
                {h > 0 && formatHour(h)}
              </span>
            ))}
          </div>
          <div className="tgrid__lines" aria-hidden="true">
            {HOURS.map((h) => (
              <span key={h} />
            ))}
          </div>
          {dates.map((d) => (
            <div
              key={d}
              className="tgrid__col"
              onClick={(e) => {
                if (e.target !== e.currentTarget) return;
                const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                const m = Math.max(0, Math.min(23 * 60 + 30, Math.floor((y / HOUR_PX) * 2) * 30));
                onSlot(e, d, fromMinutes(m));
              }}
            >
              {placeBlocks(blocks, d).map(({ item, top, bottom, column, columns }) => (
                <button
                  key={item.key}
                  type="button"
                  className={`tgrid__block${item.hatched ? " hatched" : ""}${item.peer ? " peer-event" : ""}`}
                  style={
                    {
                      top: (top / 60) * HOUR_PX,
                      height: ((bottom - top) / 60) * HOUR_PX,
                      left: `${(column / columns) * 100}%`,
                      width: `${100 / columns}%`,
                      "--event": item.color,
                    } as CSSProperties
                  }
                  onClick={() => open(item.target)}
                  onContextMenu={(e) => handlers.onMenu(e, item.target)}
                >
                  <span className="tgrid__block-title">{item.title}</span>
                  <span className="tgrid__block-time">{formatTime(item.start_time!)}</span>
                  {item.owner && <span className="tgrid__owner">{item.owner}</span>}
                </button>
              ))}
              {due
                .filter((item) => item.due_date === d && item.due_time !== null)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`tgrid__marker${item.completed_at !== null ? " tgrid__item--done" : ""}`}
                    style={{ top: (toMinutes(item.due_time!) / 60) * HOUR_PX, borderColor: paletteVar(lists[item.list_id]?.color ?? "gray") }}
                    onClick={() => handlers.onItem(item)}
                    onContextMenu={(e) => handlers.onMenu(e, { kind: "item", item })}
                  >
                    {formatTime(item.due_time!)} {item.title}
                  </button>
                ))}
              {d === now.date && (
                <span className="tgrid__now" style={{ top: (toMinutes(now.time) / 60) * HOUR_PX }} aria-label="Now" />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
