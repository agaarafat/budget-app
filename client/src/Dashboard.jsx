import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, Cell, ReferenceLine,
} from 'recharts';
import { api, money, money0, MONTHS, C } from './api.js';

const now = new Date();

export default function Dashboard({ goTo }) {
  // What is chosen in the filter. The page itself follows the loaded data (see below).
  const [pickedView, setView] = useState('month');
  const [pickedYear, setYear] = useState(now.getFullYear());
  const [pickedMonth, setMonth] = useState(now.getMonth() + 1);
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true; // ignore an answer that arrives after the filter changed again
    api.dashboard({ year: pickedYear, month: pickedView === 'month' ? pickedMonth : '' })
      .then((x) => { if (current) { setD(x); setError(''); } })
      .catch((e) => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [pickedView, pickedYear, pickedMonth]);

  if (error) return <div className="banner error">{error}</div>;
  if (!d) return <div className="card muted">Loading…</div>;

  // Until new numbers arrive the old ones stay on screen, so labels and layout must match those.
  const { year, month } = d;
  const view = month ? 'month' : 'year';
  const label = view === 'month' ? `${MONTHS[month - 1]} ${year}` : String(year);
  const prevLabel = view === 'month' ? (month === 1 ? `Dec ${year - 1}` : MONTHS[month - 2]) : String(year - 1);
  const t = d.totals;
  const empty = !t.income && !t.spent && !t.saved;
  const g = d.gaps;
  const hasBudget = g.monthlyBudget > 0;
  const scopeGap = view === 'month' ? g.month : g.year;

  return (
    <div className="dash">
      <div className="card toolbar dash-filters">
        <div className="seg">
          <button className={pickedView === 'month' ? 'on' : ''} onClick={() => setView('month')}>Monthly</button>
          <button className={pickedView === 'year' ? 'on' : ''} onClick={() => setView('year')}>Yearly</button>
        </div>
        <label>Year
          <select value={pickedYear} onChange={(e) => setYear(Number(e.target.value))}>
            {[...new Set([...d.years, pickedYear])].sort((a, b) => b - a).map((y) => <option key={y}>{y}</option>)}
          </select>
        </label>
        {pickedView === 'month' && (
          <label>Month
            <select value={pickedMonth} onChange={(e) => setMonth(Number(e.target.value))}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </label>
        )}
        <span className="spacer" />
        <span className="muted">Showing <strong>{label}</strong> · compared with {prevLabel}</span>
      </div>

      {empty && (
        <div className="banner info">
          Nothing recorded for {label} yet. Add <a onClick={() => goTo('income')}>income</a>,{' '}
          <a onClick={() => goTo('entry')}>spending</a> or <a onClick={() => goTo('savings')}>savings</a>, and set
          your <a onClick={() => goTo('budgets')}>budgets</a>.
        </div>
      )}

      <div className="kpis">
        <Kpi title="Income" value={t.income} prev={d.previous.income} prevLabel={prevLabel} goodWhenUp color={C.income} />
        <Kpi title="Spent" value={t.spent} prev={d.previous.spent} prevLabel={prevLabel} color={C.spent}
          sub={t.outsideSpent > 0 ? `${money0(t.outsideSpent)} outside the budget` : null} />
        <Kpi title="Saved" value={t.saved} prev={d.previous.saved} prevLabel={prevLabel} goodWhenUp color={C.saved}
          sub={t.savingsRate != null ? `${t.savingsRate.toFixed(1)}% of income` : null} />
        <Kpi title="Left over" value={t.net} prev={d.previous.net} prevLabel={prevLabel} goodWhenUp
          sub="income − spent − saved" negativeIsBad />
        <div className="kpi">
          <span className="kpi-title">Discounts and waived tax</span>
          <strong className="kpi-value">{money(t.notPaid)}</strong>
          <span className="kpi-sub">{money(t.discount)} discounts · {money(t.taxWaived)} tax</span>
          <span className="kpi-sub muted">{view === 'month' && `${money(t.notPaidYear)} in ${year} · `}{money(t.notPaidAllTime)} all time</span>
        </div>
        <div className="kpi">
          <span className="kpi-title">{view === 'month' ? 'Monthly' : 'Yearly'} budget gap</span>
          {!hasBudget ? (
            <><strong className="kpi-value muted">—</strong>
              <span className="kpi-sub"><a onClick={() => goTo('budgets')}>Build your budget</a> to see this</span></>
          ) : (
            <>
              <strong className={`kpi-value ${scopeGap.gap < 0 ? 'bad' : ''}`}>{money0(Math.abs(scopeGap.gap))}</strong>
              <span className="kpi-sub">{scopeGap.gap >= 0 ? <span className="good">✓ under budget</span> : <span className="bad">⚠ over budget</span>}</span>
              <span className="kpi-sub muted">{money0(scopeGap.spent)} spent of {money0(scopeGap.budget)}</span>
            </>
          )}
        </div>
      </div>

      <div className="grid2">
        <Panel title={`Budget vs expenses · ${year}`} wide
          note="Expenses include everything you spent, inside and outside the budget. Gap = budget − expenses. A yearly bill paid in one month makes that month look over budget; the full-year gap evens it out."
          table={<SimpleTable head={['Month', 'Budget', 'Expenses', 'Gap', 'Gap so far this year']}
            rows={d.months.map((m) => [MONTHS[m.month - 1], money(m.budget), money(m.spent), money(m.gap), m.runningGap == null ? '—' : money(m.runningGap)])} />}>
          {!hasBudget ? (
            <p className="muted">Your budget is empty. <a onClick={() => goTo('budgets')}>Pick items for your budget</a> to compare it with what you spend.</p>
          ) : (
            <div className="gapwrap">
              <div className="gapcards">
                {view === 'month' && <GapCard title={`${MONTHS[month - 1]} ${year}`} budget={g.month.budget} spent={g.month.spent} gap={g.month.gap} />}
                <GapCard title={`Full year ${year}`} budget={g.year.budget} spent={g.year.spent} gap={g.year.gap}
                  gapLabel={['left in the yearly budget', 'over the yearly budget']} />
                {g.year.monthsElapsed > 0 && g.year.monthsElapsed < 12 && (
                  <GapCard title={`Pace: Jan–${MONTHS[g.year.monthsElapsed - 1]}`} budget={g.year.budgetToDate} spent={g.year.spentToDate}
                    gap={g.year.gapToDate} gapLabel={['ahead of budget so far', 'behind budget so far']} />
                )}
              </div>
              <div className="gapchart">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={d.months.map((m) => ({ ...m, name: MONTHS[m.month - 1] }))} barGap={2} barCategoryGap="28%"
                    margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={C.grid} />
                    <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: C.axis }} tick={{ fill: C.ink2, fontSize: 12 }} />
                    <YAxis tickFormatter={money0} tickLine={false} axisLine={false} tick={{ fill: C.ink2, fontSize: 12 }} width={70} />
                    <Tooltip content={<GapTip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
                    <Legend iconType="square" wrapperStyle={{ fontSize: 13 }} formatter={(v) => <span style={{ color: C.ink2 }}>{v}</span>} />
                    <Bar isAnimationActive={false} dataKey="budget" name="Monthly budget" fill={C.budget} radius={[4, 4, 0, 0]} />
                    <Bar isAnimationActive={false} dataKey="spent" name="Expenses" fill={C.spent} radius={[4, 4, 0, 0]}>
                      {d.months.map((m) => <Cell key={m.month} fill={m.spent > m.budget ? C.critical : C.spent} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
                <div className="legend small muted"><span><i className="swatch" style={{ background: C.critical }} />⚠ Expenses above the monthly budget</span></div>
              </div>
            </div>
          )}
        </Panel>

        <Panel title={`Income, spending and savings by month · ${year}`} wide
          table={<MonthTable months={d.months} />}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={d.months.map((m) => ({ ...m, name: MONTHS[m.month - 1] }))} barGap={2} barCategoryGap="22%"
              margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: C.axis }} tick={{ fill: C.ink2, fontSize: 12 }} />
              <YAxis tickFormatter={money0} tickLine={false} axisLine={false} tick={{ fill: C.ink2, fontSize: 12 }} width={70} />
              <Tooltip content={<MonthTip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
              <Legend iconType="square" wrapperStyle={{ fontSize: 13 }} formatter={(v) => <span style={{ color: C.ink2 }}>{v}</span>} />
              <Bar isAnimationActive={false} dataKey="income" name="Income" fill={C.income} radius={[4, 4, 0, 0]} />
              <Bar isAnimationActive={false} dataKey="spent" name="Spent" fill={C.spent} radius={[4, 4, 0, 0]} />
              <Bar isAnimationActive={false} dataKey="saved" name="Saved" fill={C.saved} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title={`Left over each month · ${year}`}
          note="Blue = money left after spending and saving. Red = spent or saved more than came in."
          table={<SimpleTable head={['Month', 'Left over']} rows={d.months.map((m) => [MONTHS[m.month - 1], money(m.net)])} />}>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={d.months.map((m) => ({ ...m, name: MONTHS[m.month - 1] }))} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: C.ink2, fontSize: 12 }} />
              <YAxis tickFormatter={money0} tickLine={false} axisLine={false} tick={{ fill: C.ink2, fontSize: 12 }} width={70} />
              <ReferenceLine y={0} stroke={C.axis} />
              <Tooltip formatter={(v) => [money(v), 'Left over']} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
              <Bar isAnimationActive={false} dataKey="net" name="Left over" radius={[4, 4, 4, 4]}>
                {d.months.map((m) => <Cell key={m.month} fill={m.net < 0 ? C.negative : C.positive} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title={`Savings goals`} note="All-time progress toward each goal."
          table={<SimpleTable head={['Goal', 'Saved', 'Target', 'Per month needed']}
            rows={d.goals.map((g) => [g.name, money(g.saved), money(g.target), g.per_month != null ? money(g.per_month) : '—'])} />}>
          {d.goals.length === 0 && <p className="muted">No goals yet. <a onClick={() => goTo('savings')}>Create one</a>, e.g. Kurban, Zakat or vacation.</p>}
          {d.goals.map((g) => (
            <div key={g.id} className="goalrow">
              <div className="goalhead"><strong>{g.name}</strong>
                <span>{money0(g.saved)} <span className="muted">of {money0(g.target)}</span></span></div>
              <div className="track"><div style={{ width: `${g.pct}%`, background: C.saved }} /></div>
              <div className="muted small">
                {g.pct >= 100 ? '✓ Reached' : `${g.pct.toFixed(0)}% · ${money0(g.remaining)} to go`}
                {g.target_date && g.pct < 100 && ` · ${money0(g.per_month)}/month until ${g.target_date}`}
              </div>
            </div>
          ))}
        </Panel>

        <Panel title={`Discounts and waived tax · ${year}`} wide
          note="What you did not have to pay. It is already left out of your spending, so it does not change the money left over. Returned items are taken off."
          table={<SimpleTable head={['Month', 'Discounts', 'Tax waived', 'Total', 'Total so far this year']}
            rows={d.months.map((m) => [MONTHS[m.month - 1], money(m.discount), money(m.taxWaived), money(m.notPaid), money(m.notPaidSoFar)])} />}>
          {d.months.every((m) => !m.discount && !m.taxWaived) ? (
            <p className="muted">None in {year} yet. Enter discounts and choose the tax charged when you add <a onClick={() => goTo('entry')}>spending</a>.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={d.months.map((m) => ({ ...m, name: MONTHS[m.month - 1] }))} stackOffset="sign" maxBarSize={40}
                margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: C.axis }} tick={{ fill: C.ink2, fontSize: 12 }} />
                <YAxis tickFormatter={money} tickLine={false} axisLine={false} tick={{ fill: C.ink2, fontSize: 12 }} width={80} />
                <ReferenceLine y={0} stroke={C.axis} />
                <Tooltip content={<NotPaidTip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
                <Legend iconType="square" wrapperStyle={{ fontSize: 13 }} formatter={(v) => <span style={{ color: C.ink2 }}>{v}</span>} />
                <Bar isAnimationActive={false} dataKey="discount" name="Discounts" stackId="n" fill={C.discount} stroke="#fff" />
                <Bar isAnimationActive={false} dataKey="taxWaived" name="Tax waived" stackId="n" fill={C.taxWaived} stroke="#fff" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Panel>

        <Panel title={`Budget vs spent by category · ${label}`} wide
          note={`Only items in your budget, compared with the ${view === 'month' ? 'monthly' : 'yearly'} plan. The table shows each item.`}
          table={<SimpleTable head={['Item', 'Category', 'Budget', 'Spent', 'Gap']}
            rows={d.budgetItems.map((b) => [b.item_name, b.category_name, money(b.budget), money(b.spent), money(b.budget - b.spent)])} />}>
          <BudgetBars cats={d.categories.filter((c) => c.spent || c.budget)} goTo={goTo} />
        </Panel>

        <Panel title={`Where the money went · ${label}`} note="Top items by amount spent."
          table={<SimpleTable head={['Item', 'Category', 'Spent']} rows={d.topItems.map((i) => [i.item_name, i.category_name, money(i.total)])} />}>
          <RankBars rows={d.topItems.map((i) => ({ label: i.item_name, sub: i.category_name, value: i.total }))} color={C.spent} empty="No spending recorded." />
        </Panel>

        <Panel title={`Spending outside your budget · ${label}`}
          note={t.outsideSpent > 0 ? `${money(t.outsideSpent)} in total on items that are not in your budget.` : 'Items you buy that are not in your budget show up here.'}
          table={<SimpleTable head={['Item', 'Category', 'Spent']} rows={d.outsideItems.map((i) => [i.item_name, i.category_name, money(i.total)])} />}>
          <RankBars rows={d.outsideItems.map((i) => ({ label: i.item_name, sub: i.category_name, value: i.total }))} color={C.spent} empty="Nothing outside the budget." />
        </Panel>

        <Panel title={`Income by source · ${label}`}
          table={<SimpleTable head={['Source', 'Amount']} rows={d.incomeBySource.map((i) => [i.source, money(i.total)])} />}>
          <RankBars rows={d.incomeBySource.map((i) => ({ label: i.source, value: i.total }))} color={C.income} empty="No income recorded." />
        </Panel>
      </div>
    </div>
  );
}

function Kpi({ title, value, prev, prevLabel, goodWhenUp, color, sub, negativeIsBad }) {
  const diff = value - prev;
  const pct = prev ? (diff / Math.abs(prev)) * 100 : null;
  const good = goodWhenUp ? diff >= 0 : diff <= 0;
  return (
    <div className="kpi">
      <span className="kpi-title">{color && <i className="swatch" style={{ background: color }} />}{title}</span>
      <strong className={`kpi-value ${negativeIsBad && value < 0 ? 'bad' : ''}`}>{money0(value)}</strong>
      {sub && <span className="kpi-sub">{sub}</span>}
      <span className="kpi-sub">
        {diff === 0 || (!prev && !value) ? <span className="muted">Same as {prevLabel}</span> : (
          <span className={good ? 'good' : 'bad'}>
            {diff > 0 ? '▲' : '▼'} {money0(Math.abs(diff))}{pct != null && ` (${Math.abs(pct).toFixed(0)}%)`}
          </span>
        )}{(diff !== 0 && (prev || value)) ? <span className="muted"> vs {prevLabel}</span> : null}
      </span>
    </div>
  );
}

function Panel({ title, note, table, wide, children }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={`card panel ${wide ? 'wide' : ''}`}>
      <div className="panel-head">
        <h3>{title}</h3>
        {table && <button className="link" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show table'}</button>}
      </div>
      {note && <p className="muted small">{note}</p>}
      {asTable ? table : children}
    </section>
  );
}

function MonthTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const m = payload[0].payload;
  return (
    <div className="tip">
      <strong>{label}</strong>
      {payload.map((p) => (
        <div key={p.dataKey} className="tip-row"><i className="swatch" style={{ background: p.color }} />{p.name}<span>{money(p.value)}</span></div>
      ))}
      <div className="tip-row total">Left over<span className={m.net < 0 ? 'bad' : ''}>{money(m.net)}</span></div>
    </div>
  );
}

function NotPaidTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const m = payload[0].payload;
  return (
    <div className="tip">
      <strong>{label}</strong>
      <div className="tip-row"><i className="swatch" style={{ background: C.discount }} />Discounts<span>{money(m.discount)}</span></div>
      <div className="tip-row"><i className="swatch" style={{ background: C.taxWaived }} />Tax waived<span>{money(m.taxWaived)}</span></div>
      <div className="tip-row total">Total<span>{money(m.notPaid)}</span></div>
      <div className="tip-row small">So far this year<span>{money(m.notPaidSoFar)}</span></div>
    </div>
  );
}

function BudgetBars({ cats, goTo }) {
  if (!cats.length) return <p className="muted">Your budget is empty. <a onClick={() => goTo('budgets')}>Pick items for your budget</a>.</p>;
  const max = Math.max(...cats.map((c) => Math.max(c.spent, c.budget || 0)), 1);
  return (
    <div className="bullets">
      {cats.map((c) => {
        const over = c.budget != null && c.spent > c.budget;
        return (
          <div key={c.name} className="bullet" title={`${c.name}: spent ${money(c.spent)}${c.budget != null ? ` of ${money(c.budget)}` : ''}`}>
            <span className="b-name">{c.name}</span>
            <div className="b-track">
              {c.budget != null && <div className="b-budget" style={{ width: `${(c.budget / max) * 100}%` }} />}
              <div className="b-spent" style={{ width: `${Math.max(0, c.spent / max) * 100}%`, background: over ? C.critical : C.spent }} />
              {c.budget != null && <div className="b-tick" style={{ left: `${(c.budget / max) * 100}%` }} />}
            </div>
            <span className="b-val">
              {money0(c.spent)}
              {c.budget == null ? <span className="muted"> · no budget</span>
                : over ? <span className="bad"> · ⚠ over by {money(c.spent - c.budget)}</span>
                  : <span className="muted"> · {money(c.budget - c.spent)} left</span>}
            </span>
          </div>
        );
      })}
      <div className="legend small muted">
        <span><i className="swatch" style={{ background: C.spent }} />Spent</span>
        <span><i className="swatch" style={{ background: C.track, outline: '1px solid #c2c2c2' }} />Budget</span>
        <span><i className="swatch" style={{ background: C.critical }} />⚠ Over budget</span>
      </div>
    </div>
  );
}

function RankBars({ rows, color, empty }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="rank">
      {rows.map((r) => (
        <div key={r.label + (r.sub || '')} className="rank-row" title={`${r.label}: ${money(r.value)}`}>
          <span className="r-name">{r.label}{r.sub && <span className="muted small"> · {r.sub}</span>}</span>
          <div className="r-bar"><div style={{ width: `${(r.value / max) * 100}%`, background: color }} /></div>
          <span className="r-val">{money0(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

function MonthTable({ months }) {
  return <SimpleTable head={['Month', 'Income', 'Spent', 'Saved', 'Left over']}
    rows={months.map((m) => [MONTHS[m.month - 1], money(m.income), money(m.spent), money(m.saved), money(m.net)])} />;
}

function SimpleTable({ head, rows }) {
  return (
    <div className="table-wrap"><table className="compact">
      <thead><tr>{head.map((h, i) => <th key={h} className={i ? 'num' : ''}>{h}</th>)}</tr></thead>
      <tbody>{rows.length ? rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'num' : ''}>{c}</td>)}</tr>)
        : <tr><td colSpan={head.length} className="muted center">No data</td></tr>}</tbody>
    </table></div>
  );
}

function GapCard({ title, budget, spent, gap, gapLabel = ['under budget', 'over budget'] }) {
  const pct = budget > 0 ? Math.max(0, Math.min(100, (spent / budget) * 100)) : 0;
  return (
    <div className="gapcard">
      <span className="kpi-title">{title}</span>
      <div className="gaprow"><span>Budget</span><span>{money(budget)}</span></div>
      <div className="gaprow"><span>Expenses</span><span>{money(spent)}</span></div>
      <div className="meter"><div style={{ width: `${pct}%`, background: gap < 0 ? C.critical : C.spent }} /></div>
      <div className={`gaprow gapline ${gap < 0 ? 'bad' : 'good'}`}>
        <span>{gap < 0 ? '⚠ ' : '✓ '}{money(Math.abs(gap))}</span><span className="small">{gap < 0 ? gapLabel[1] : gapLabel[0]}</span>
      </div>
    </div>
  );
}

function GapTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const m = payload[0].payload;
  return (
    <div className="tip">
      <strong>{label}</strong>
      <div className="tip-row"><i className="swatch" style={{ background: C.budget }} />Monthly budget<span>{money(m.budget)}</span></div>
      <div className="tip-row"><i className="swatch" style={{ background: m.spent > m.budget ? C.critical : C.spent }} />Expenses<span>{money(m.spent)}</span></div>
      <div className="tip-row total">{m.gap < 0 ? '⚠ Over by' : 'Under by'}<span className={m.gap < 0 ? 'bad' : ''}>{money(Math.abs(m.gap))}</span></div>
      {m.runningGap != null && <div className="tip-row small">Gap so far this year<span className={m.runningGap < 0 ? 'bad' : ''}>{money(m.runningGap)}</span></div>}
    </div>
  );
}
