"use client";

import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { money } from "@/lib/format";
import { MONTHS } from "@/lib/period";
import type { OverviewPoint } from "@/lib/types";

const axisFmt = new Intl.NumberFormat("es-ES", { notation: "compact", maximumFractionDigits: 1 });
const axisLabel = (n: number) => (Math.abs(n) < 100_000 ? n.toLocaleString("es-ES") : axisFmt.format(n));
const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

/** "Mié 2 de diciembre" o "Diciembre 2026". */
export function pointLabel(period: string): string {
  const [y, m, d] = period.split("-").map(Number);
  if (!d) return `${MONTHS[m - 1]} ${y}`;
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]} ${d} de ${MONTHS[m - 1].toLowerCase()}`;
}

/** Etiqueta corta del eje, o null si en esa posición no cabe. */
function tickLabel(period: string, count: number): string | null {
  const [y, m, d] = period.split("-").map(Number);
  if (!d) return MONTHS[m - 1][0];
  if (count <= 7) return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]} ${d}`;
  return d % 7 === 1 ? String(d) : null;
}

/** Paso redondo (1, 2, 2,5 o 5 × 10ⁿ) igual o mayor que `raw`. */
function niceStep(raw: number): number {
  const base = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5].find((k) => k * base >= raw) ?? 10) * base;
}

/**
 * Posición elegida con el ratón, el dedo o las flechas. Cada columna ocupa todo su ancho, así no hace falta
 * acertar en la barra. Con el dedo la selección se mantiene al levantarlo, para poder leerla.
 */
function useScrub(count: number) {
  const [active, setActive] = useState<number | null>(null);
  const pick = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * count);
    setActive(Math.min(count - 1, Math.max(0, i)));
  };
  const handlers = {
    tabIndex: 0,
    onPointerDown: pick,
    onPointerMove: pick,
    onPointerLeave: (e: PointerEvent) => e.pointerType === "mouse" && setActive(null),
    onBlur: () => setActive(null),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Escape") setActive(null);
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const step = e.key === "ArrowRight" ? 1 : -1;
      setActive((i) => (i === null ? (step > 0 ? 0 : count - 1) : Math.min(count - 1, Math.max(0, i + step))));
    },
  };
  return { active: active !== null && active < count ? active : null, handlers };
}

/** Marco común: lectura arriba, zona del gráfico, valores del eje a la derecha y fechas abajo. */
function Plot({
  series,
  label,
  readout,
  ticks,
  active,
  handlers,
  children,
}: {
  series: OverviewPoint[];
  label: string;
  readout: ReactNode;
  /** `top`: posición en % desde arriba. */
  ticks: { label: string; top: number }[];
  active: number | null;
  handlers: ReturnType<typeof useScrub>["handlers"];
  children: ReactNode;
}) {
  return (
    <div>
      <div aria-live="polite" className="min-h-10">
        {readout}
      </div>
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)_2.75rem]">
        <div
          {...handlers}
          role="group"
          aria-label={`${label}. Usa las flechas izquierda y derecha para ver cada valor.`}
          className="relative h-44 cursor-crosshair touch-pan-y rounded-lg outline-none select-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {ticks.map((t) => (
            <span key={t.top} aria-hidden className="absolute inset-x-0 h-px bg-line" style={{ top: `${t.top}%` }} />
          ))}
          {active !== null && (
            <span
              aria-hidden
              className="absolute inset-y-0 w-px bg-cream/30"
              style={{ left: `${((active + 0.5) / series.length) * 100}%` }}
            />
          )}
          {children}
        </div>
        <div aria-hidden className="relative">
          {ticks.map((t) => (
            <span
              key={t.top}
              className="num absolute right-0 -translate-y-1/2 text-[10px] whitespace-nowrap text-muted"
              style={{ top: `${t.top}%` }}
            >
              {t.label}
            </span>
          ))}
        </div>
        <div aria-hidden className="relative mt-2.5 h-3.5">
          {series.map((p, i) => {
            const text = tickLabel(p.period, series.length);
            return (
              text && (
                <span
                  key={p.period}
                  className="absolute -translate-x-1/2 text-[10px] whitespace-nowrap text-muted"
                  style={{ left: `${((i + 0.5) / series.length) * 100}%` }}
                >
                  {text}
                </span>
              )
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Ingresos y gastos en barras.
 * - Por meses (año): ingresos hacia arriba y gastos hacia abajo con la misma escala, para compararlos.
 * - Por días: una franja para cada uno con su propia escala, porque un sueldo haría invisibles los gastos diarios.
 */
export function FlowChart({ series, income, expenses }: { series: OverviewPoint[]; income: number; expenses: number }) {
  const { active, handlers } = useScrub(series.length);
  const maxIncome = Math.max(0, ...series.map((p) => p.income));
  const maxExpense = Math.max(0, ...series.map((p) => p.expenses));
  const point = active !== null ? series[active] : null;
  const byDay = series[0]?.period.length > 7;

  // Cada tipo: dónde está su línea de base, cuánto mide su escala (en % del alto) y hacia dónde crece.
  let ticks: { label: string; top: number }[] = [];
  let incomeBars: Bars;
  let expenseBars: Bars;
  if (byDay) {
    const incomeMax = niceStep(maxIncome || 1);
    const expenseMax = niceStep(maxExpense || 1);
    incomeBars = { base: 38, scale: 38 / incomeMax, up: true };
    expenseBars = { base: 100, scale: 48 / expenseMax, up: true };
    ticks = [
      ...(maxIncome ? [{ label: axisLabel(incomeMax), top: 0 }] : []),
      { label: "0", top: 38 },
      ...(maxExpense ? [{ label: axisLabel(expenseMax), top: 52 }, { label: axisLabel(expenseMax / 2), top: 76 }] : []),
      { label: "0", top: 100 },
    ];
  } else {
    const step = niceStep((maxIncome + maxExpense || 1) / 3);
    const up = Math.ceil(maxIncome / step) * step;
    const range = up + Math.ceil(maxExpense / step) * step || 1;
    const top = (v: number) => ((up - v) / range) * 100;
    incomeBars = { base: top(0), scale: 100 / range, up: true };
    expenseBars = { base: top(0), scale: 100 / range, up: false };
    for (let v = up; v >= up - range - step / 2; v -= step) ticks.push({ label: axisLabel(Math.abs(v)), top: top(v) });
  }

  return (
    <Plot
      series={series}
      label="Ingresos y gastos"
      active={active}
      handlers={handlers}
      ticks={ticks}
      readout={
        <>
          <p className="text-xs text-muted">{point ? pointLabel(point.period) : "Total del periodo"}</p>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Key color="var(--color-income)" label="Ingresos" value={point ? point.income : income} />
            <Key color="var(--color-expense)" label="Gastos" value={point ? point.expenses : expenses} />
          </p>
        </>
      }
    >
      {[...new Set([incomeBars.base, expenseBars.base])].map((top) => (
        <span key={top} aria-hidden className="absolute inset-x-0 h-px bg-faint" style={{ top: `${top}%` }} />
      ))}
      <div aria-hidden className="absolute inset-0 flex">
        {series.map((p, i) => (
          <div key={p.period} className={`relative flex-1 transition-opacity ${active !== null && active !== i ? "opacity-45" : ""}`}>
            <Bar value={p.income} bars={incomeBars} className="bg-income" />
            <Bar value={p.expenses} bars={expenseBars} className="bg-expense" />
          </div>
        ))}
      </div>
    </Plot>
  );
}

interface Bars {
  base: number;
  scale: number;
  up: boolean;
}

function Bar({ value, bars, className }: { value: number; bars: Bars; className: string }) {
  if (value <= 0) return null;
  const side = bars.up ? { bottom: `calc(${100 - bars.base}% + 1px)` } : { top: `calc(${bars.base}% + 1px)` };
  return (
    <span
      className={`absolute left-1/2 w-[70%] max-w-6 min-w-0.5 -translate-x-1/2 ${bars.up ? "rounded-t-[4px]" : "rounded-b-[4px]"} ${className}`}
      style={{ ...side, height: `max(2px, ${value * bars.scale}% - 1px)` }}
    />
  );
}

function Key({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: color }} />
      <span className="text-muted">{label}</span>
      <span className="num font-semibold">{money(value)}</span>
    </span>
  );
}

/** Saldo al final de cada día o mes. Se corta en el último periodo empezado. */
export function BalanceChart({ series, currency }: { series: OverviewPoint[]; currency: string }) {
  const { active, handlers } = useScrub(series.length);
  const points = series.flatMap((p, i) => (p.closingBalance === null ? [] : [{ i, value: p.closingBalance, period: p.period }]));
  const last = points[points.length - 1];
  if (!last) return <p className="py-10 text-center text-sm text-muted">Este periodo aún no ha empezado.</p>;

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = niceStep((max - min || Math.abs(max) / 10 || 1) / 2);
  const low = Math.floor(min / step) * step;
  let high = Math.ceil(max / step) * step;
  if (high === low) high = low + step;

  const x = (i: number) => ((i + 0.5) / series.length) * 100;
  const y = (v: number) => ((high - v) / (high - low)) * 100;
  const ticks = [];
  for (let v = high; v >= low - step / 2; v -= step) ticks.push({ label: axisLabel(Math.round(v * 100) / 100), top: y(v) });

  // Sobre un día que aún no ha llegado se lee el último saldo conocido.
  const shown = points.find((p) => p.i === active) ?? last;
  return (
    <Plot
      series={series}
      label="Evolución del saldo"
      active={active === null ? null : shown.i}
      handlers={handlers}
      ticks={ticks}
      readout={
        <>
          <p className="text-xs text-muted">Saldo al final {shown.period.length > 7 ? "del" : "de"} {pointLabel(shown.period).toLowerCase()}</p>
          <p className="num mt-0.5 text-lg font-semibold">
            {money(shown.value)} <span className="text-xs font-normal text-muted">{currency}</span>
          </p>
        </>
      }
    >
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        <polyline
          points={points.map((p) => `${x(p.i)},${y(p.value)}`).join(" ")}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        aria-hidden
        className="absolute size-2.5 -translate-1/2 rounded-full bg-accent ring-2 ring-surface"
        style={{ left: `${x(shown.i)}%`, top: `${y(shown.value)}%` }}
      />
    </Plot>
  );
}
