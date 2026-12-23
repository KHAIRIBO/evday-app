'use client';

import { useState, type KeyboardEvent } from 'react';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (date: string) => `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;

/** The next round number the axis can end on. Even, so its middle line is a whole number too. */
function axisTop(max: number) {
  for (let step = 1; ; step *= 10) for (const n of [2, 4, 10]) if (n * step >= max) return n * step;
}

/** One number per day for the last 30 days. Only the highest day is lime, as in the phone's own chart. */
export function DayBars({ title, unit, days }: { title: string; unit: [one: string, many: string]; days: { date: string; count: number }[] }) {
  const [at, setAt] = useState<number | null>(null);
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const max = Math.max(...days.map((d) => d.count));
  const top = axisTop(max);
  const peak = max > 0 ? days.findLastIndex((d) => d.count === max) : -1;
  const say = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? unit[0] : unit[1]}`;
  const shown = at === null ? null : days[at];

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setAt((i) => Math.min(days.length - 1, Math.max(0, (i ?? days.length - 1) + (i === null ? 0 : step))));
  }

  return (
    <figure className="chart">
      <figcaption>
        <h2>{title}</h2>
        <p>{say(total)} in 30 days</p>
      </figcaption>

      <div
        className="plot"
        role="img"
        tabIndex={0}
        aria-label={peak < 0 ? `${title}: none yet` : `${title}. Most: ${say(max)} on ${day(days[peak].date)}. Use the arrow keys to read each day.`}
        onKeyDown={onKeyDown}
        onFocus={(e) => e.target.matches(':focus-visible') && setAt(days.length - 1)}
        onBlur={() => setAt(null)}
        onPointerLeave={() => setAt(null)}>
        {[top, top / 2, 0].map((value) => (
          <div key={value} className="grid" style={{ bottom: `${(value / top) * 100}%` }}>
            <span>{value.toLocaleString('en')}</span>
          </div>
        ))}
        <div className="cols">
          {days.map((d, i) => (
            <div key={d.date} className="col" data-at={at === i || undefined} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
              {i === peak && at === null && <b style={{ bottom: `${(d.count / top) * 100}%` }}>{d.count.toLocaleString('en')}</b>}
              {d.count > 0 && <i data-peak={i === peak || undefined} style={{ height: `${(d.count / top) * 100}%` }} />}
            </div>
          ))}
        </div>
        {shown && at !== null && (
          <div className="tip" role="status" style={{ left: `${((at + 0.5) / days.length) * 100}%` }} data-side={at < 5 ? 'start' : at > days.length - 6 ? 'end' : undefined}>
            <strong>{say(shown.count)}</strong>
            {day(shown.date)}
          </div>
        )}
      </div>
      <div className="axis" aria-hidden="true">
        <span>{day(days[0].date)}</span>
        <span>{day(days[Math.floor(days.length / 2)].date)}</span>
        <span>{day(days[days.length - 1].date)}</span>
      </div>

      <details>
        <summary>Show as a table</summary>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">{unit[1][0].toUpperCase() + unit[1].slice(1)}</th>
              </tr>
            </thead>
            <tbody>
              {days.toReversed().map((d) => (
                <tr key={d.date}>
                  <td>{day(d.date)}</td>
                  <td>{d.count.toLocaleString('en')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
