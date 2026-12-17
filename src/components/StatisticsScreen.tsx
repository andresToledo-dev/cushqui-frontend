"use client";

import { ChevronDown, TriangleAlert } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { money } from "@/lib/format";
import { leftScreenState, useAccounts, useCategories, useOverview, useTabScroll } from "@/lib/hooks";
import { NEUTRAL } from "@/lib/icons";
import { comparisonRange, containsNow, periodRange, shortDate, type CompareMode, type PeriodMode } from "@/lib/period";
import { useMonthStartDay, usePeriod } from "@/lib/period-store";
import type { Overview, OverviewAccount, OverviewCategory, OverviewChange, OverviewQuery, OverviewSummary, TxType } from "@/lib/types";
import { AccountPickerModal } from "./AccountPickerModal";
import { FixedScreen, SidebarToggle } from "./AppShell";
import { PeriodFilter } from "./PeriodFilter";
import { BalanceChart, FlowChart, pointLabel } from "./StatisticsCharts";
import { statisticsMovementsHref } from "./StatisticsTransactionsScreen";
import { Button, EmptyState, IconBadge, Spinner, Tabs } from "./ui";

const SCREEN = "estadisticas";
const COMPARE_KEY = "cushqui.stats.compare";
/** Categorías que se muestran en "Qué ha cambiado". */
const MAX_CHANGES = 6;

const PREVIOUS_LABEL: Record<PeriodMode, string> = {
  week: "7 días antes",
  month: "mes anterior",
  year: "año anterior",
};

function readCompare(): CompareMode {
  try {
    if (localStorage.getItem(COMPARE_KEY) === "lastYear") return "lastYear";
  } catch {}
  return "previous";
}

const percent = (n: number) => `${n.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %`;
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${money(Math.abs(n))}`;

/** Estadísticas de un periodo. Los cálculos los hace el backend (GET /statistics/overview). */
export function StatisticsScreen() {
  const [period, setPeriod] = usePeriod();
  // Al volver de los movimientos de una barra se recuperan la cuenta, la barra y el scroll.
  const [left] = useState(() => leftScreenState<{ accountId: string | null; pinned: string | null }>(SCREEN));
  const [accountId, setAccountId] = useState<string | null>(left?.accountId ?? null);
  const [pinned, setPinned] = useState<string | null>(left?.pinned ?? null);
  const [accountPicker, setAccountPicker] = useState(false);
  // La pantalla solo se pinta en el cliente (AppShell espera a montar), así que se puede leer el almacenamiento aquí.
  const [compare, setCompare] = useState<CompareMode>(readCompare);
  const { byId } = useAccounts();
  const account = accountId ? byId.get(accountId) : undefined;

  const monthStartDay = useMonthStartDay();
  const range = periodRange(period);
  const previous = comparisonRange(period, compare);
  const query: OverviewQuery = {
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    compareFrom: previous.from.toISOString(),
    compareTo: previous.to.toISOString(),
    accountId: account?.id,
    groupBy: period.mode === "year" ? "month" : "day",
    // Explícito, para que las barras del año coincidan con los meses de la app aunque el perfil aún no haya cargado.
    monthStartDay,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
  const { data, error, isLoading, isValidating, mutate } = useOverview(query);
  const listRef = useRef<HTMLDivElement>(null);
  const { leaveOnLink } = useTabScroll(SCREEN, listRef, JSON.stringify(query), data !== undefined, { accountId, pinned });

  const changeCompare = (mode: CompareMode) => {
    setCompare(mode);
    try {
      localStorage.setItem(COMPARE_KEY, mode);
    } catch {}
  };

  return (
    <>
      <FixedScreen
        toggle={false}
        listRef={listRef}
        onListClickCapture={leaveOnLink}
        header={
          <div className="border-b border-line pb-3">
            <div className="relative flex h-11 items-center justify-center">
              <SidebarToggle className="absolute left-0" />
              <h1 className="sr-only">Estadísticas</h1>
              <button
                onClick={() => setAccountPicker(true)}
                aria-label="Elegir cuenta"
                className="flex h-10 max-w-[65%] items-center gap-2 rounded-full bg-surface px-4 text-sm font-medium transition hover:bg-surface-2"
              >
                <span className="size-2 shrink-0 rounded-full" style={{ background: account?.color ?? "#34d399" }} />
                <span className="truncate">{account ? account.name : "Todas las cuentas"}</span>
                <ChevronDown className="size-4 shrink-0 text-muted" />
              </button>
            </div>
            <PeriodFilter
              className="mt-3"
              period={period}
              onChange={setPeriod}
              loading={isValidating && !!data}
              action={
                // En un año, "anterior" y "año pasado" son lo mismo.
                period.mode !== "year" && (
                  <select
                    value={compare}
                    onChange={(e) => changeCompare(e.target.value as CompareMode)}
                    aria-label="Comparar con"
                    className="h-8 rounded-full bg-surface px-2.5 text-xs font-semibold text-cream outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <option value="previous">vs. {PREVIOUS_LABEL[period.mode]}</option>
                    <option value="lastYear">vs. año pasado</option>
                  </select>
                )
              }
            />
          </div>
        }
      >
        {error && !isLoading ? (
          <div className="mt-6">
            <EmptyState
              icon={<TriangleAlert className="size-6" />}
              title="No se pudieron cargar las estadísticas"
              text={error instanceof Error ? error.message : undefined}
            />
            <Button variant="secondary" className="mx-auto mt-4" onClick={() => mutate()}>
              Reintentar
            </Button>
          </div>
        ) : !data ? (
          <div className="grid place-items-center py-20">
            <Spinner />
          </div>
        ) : (
          // Al cambiar de periodo se mantienen los datos anteriores, atenuados, hasta que llegan los nuevos.
          <div className={`mt-4 flex flex-col gap-4 transition-opacity ${isLoading ? "opacity-50" : ""}`}>
            <Summary data={data} current={containsNow(period)} previous={previous} />
            {data.accounts && <AccountChanges accounts={data.accounts} net={data.summary.net} />}
            <Card title="Ingresos y gastos">
              <FlowChart
                series={data.series}
                income={data.summary.income}
                expenses={data.summary.expenses}
                pinned={pinned}
                onPin={setPinned}
                movementsHref={
                  period.mode === "week" ? undefined : (point, type) => statisticsMovementsHref(point, type, account?.id)
                }
              />
            </Card>
            <Card title="Evolución del saldo">
              <BalanceChart series={data.series} currency={data.currency} />
            </Card>
            <Categories data={data} />
            <DataTable data={data} />
          </div>
        )}
      </FixedScreen>
      <AccountPickerModal
        open={accountPicker}
        value={account?.id ?? null}
        showAll
        onClose={() => setAccountPicker(false)}
        onSelect={setAccountId}
      />
    </>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-surface p-4">
      <h2 className="mb-2 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** Variación frente al periodo de comparación. `goodUp`: si subir es bueno (en los gastos no lo es). */
function Delta({ change, goodUp }: { change: OverviewChange; goodUp: boolean }) {
  if (change.amount === 0) return <span className="text-muted">Sin cambios</span>;
  const up = change.amount > 0;
  return (
    <span className={`num font-semibold ${up === goodUp ? "text-ok" : "text-danger"}`}>
      {up ? "▲" : "▼"} {change.percentage === null ? money(Math.abs(change.amount)) : percent(Math.abs(change.percentage))}
    </span>
  );
}

type BalanceSummary = Omit<OverviewSummary, "transactionCount">;

const balanceChange = (s: BalanceSummary) => Math.round((s.closingBalance - s.openingBalance) * 100) / 100;

/**
 * Del saldo inicial al final, paso a paso. Las transferencias, los ajustes y las aperturas cambian el saldo pero
 * no son ahorro: si los hay, se muestran los dos subtotales para que se vea por qué no coinciden.
 */
function BalanceSteps({ summary: s, showFinal = false }: { summary: BalanceSummary; showFinal?: boolean }) {
  const change = balanceChange(s);
  const others = ([
    ["Transferencias recibidas", s.transfersIn],
    ["Transferencias enviadas", -s.transfersOut],
    ["Ajustes de saldo", s.adjustments],
    ["Apertura de cuentas", s.openings],
  ] as [string, number][]).filter(([, value]) => value !== 0);
  const hasFlow = s.income !== 0 || s.expenses !== 0;

  return (
    <dl className="text-sm">
      <Row label="Saldo inicial" value={money(s.openingBalance)} />
      {s.income !== 0 && <Row label="Ingresos" value={signed(s.income)} />}
      {s.expenses !== 0 && <Row label="Gastos" value={signed(-s.expenses)} />}
      {hasFlow && others.length > 0 && <Row label="Ahorro" value={signed(s.net)} total />}
      {others.map(([label, value]) => (
        <Row key={label} label={label} value={signed(value)} />
      ))}
      {others.length > 0 && <Row label="Cambio del saldo" value={signed(change)} total />}
      {showFinal && <Row label="Saldo final" value={money(s.closingBalance)} />}
    </dl>
  );
}

/** Cómo se pasa del saldo inicial al final, y la comparación de ingresos, gastos y ahorro. */
function Summary({ data, current, previous }: { data: Overview; current: boolean; previous: { from: Date; to: Date } }) {
  const s = data.summary;
  const diff = balanceChange(s);
  const c = data.comparison;
  // Con un ahorro anterior negativo el porcentaje no se entiende (de −100 a +50 sería "▲ 150 %"): se muestra el importe.
  const net = c && (c.summary.net > 0 ? c.changes.net : { ...c.changes.net, percentage: null });

  return (
    <>
      <section className="rounded-2xl bg-surface p-4">
        <p className="text-sm text-muted">{current ? "Saldo actual" : "Saldo al final del periodo"}</p>
        <p className="num mt-0.5 text-[32px] leading-tight font-semibold" data-testid="closing-balance">
          {money(s.closingBalance)} <span className="text-base font-medium text-muted">{data.currency}</span>
        </p>
        <p className="num text-sm text-muted">
          <span className={`font-semibold ${diff > 0 ? "text-ok" : diff < 0 ? "text-danger" : ""}`}>
            {signed(diff)} {data.currency}
            {s.openingBalance > 0 && ` (${percent(Math.abs(diff / s.openingBalance) * 100)})`}
          </span>{" "}
          en el periodo
        </p>
        <div className="mt-3 border-t border-line pt-3" data-testid="balance-steps">
          <BalanceSteps summary={s} />
        </div>
      </section>

      <section>
        <div className="grid grid-cols-3 gap-2">
          <Tile label="Ingresos" value={s.income} previous={c?.summary.income}>
            {c && <Delta change={c.changes.income} goodUp />}
          </Tile>
          <Tile label="Gastos" value={s.expenses} previous={c?.summary.expenses}>
            {c && <Delta change={c.changes.expenses} goodUp={false} />}
          </Tile>
          <Tile label="Ahorro" value={s.net} previous={c?.summary.net}>
            {net && <Delta change={net} goodUp />}
          </Tile>
        </div>
        <p className="num mt-2 px-1 text-xs text-muted">
          Comparado con {current && "el periodo completo: "}
          {shortDate(previous.from)} - {shortDate(previous.to)}
        </p>
      </section>
    </>
  );
}

/** `total`: subtotal de las líneas anteriores. */
function Row({ label, value, total = false }: { label: string; value: string; total?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-1 ${total ? "mb-1.5 border-t border-line pt-1.5" : ""}`}>
      <dt className={total ? "font-semibold" : "text-muted"}>{label}</dt>
      <dd className={`num ${total ? "font-semibold" : "font-medium"}`}>{value}</dd>
    </div>
  );
}

function Tile({
  label,
  value,
  previous,
  children,
}: {
  label: string;
  value: number;
  previous?: number;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-2xl bg-surface p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="num mt-1 truncate text-[15px] font-semibold">{money(value)}</p>
      <p className="mt-1 truncate text-xs">{children}</p>
      {previous !== undefined && (
        <p className="num mt-1 text-[11px] leading-tight text-muted">
          Antes
          <span className="block truncate">{money(previous)}</span>
        </p>
      )}
    </div>
  );
}

/** Reparto por categoría y las que más cambian, de gastos o de ingresos. */
function Categories({ data }: { data: Overview }) {
  const [type, setType] = useState<TxType>("EXPENSE");
  const ofType = useMemo(() => data.categories.filter((c) => c.type === type), [data.categories, type]);
  const ranking = ofType.filter((c) => c.amount > 0);
  const changes = ofType
    .filter((c) => c.change && c.change.amount !== 0)
    .sort((a, b) => Math.abs(b.change!.amount) - Math.abs(a.change!.amount))
    .slice(0, MAX_CHANGES);
  const word = type === "EXPENSE" ? "gastos" : "ingresos";

  return (
    <>
      <Tabs
        value={type}
        onChange={setType}
        options={[
          { value: "EXPENSE", label: "Gastos" },
          { value: "INCOME", label: "Ingresos" },
        ]}
      />
      <Card title={type === "EXPENSE" ? "En qué gastas" : "De dónde viene"}>
        {ranking.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">Sin {word} en este periodo.</p>
        ) : (
          <ul className="divide-y divide-line">
            {ranking.map((c) => (
              <CategoryRow key={c.categoryId ?? "none"} category={c} currency={data.currency} />
            ))}
          </ul>
        )}
      </Card>
      {data.comparison && (
        <Card title="Qué ha cambiado">
          {changes.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">Sin cambios en tus {word}.</p>
          ) : (
            <Changes categories={changes} goodUp={type === "INCOME"} />
          )}
        </Card>
      )}
    </>
  );
}

const categoryName = (c: OverviewCategory) => c.name ?? "Sin clasificar";

function CategoryRow({ category: c, currency }: { category: OverviewCategory; currency: string }) {
  const { byId } = useCategories();
  const [open, setOpen] = useState(false);
  const view = c.categoryId ? byId.get(c.categoryId) : undefined;
  const color = view?.color ?? NEUTRAL;
  const subs = c.subcategories.filter((s) => s.amount > 0);
  const expandable = subs.some((s) => s.subcategoryId !== null);

  const content = (
    <>
      <IconBadge icon={view?.icon ?? (c.categoryId ? "archive" : "card")} color={color} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate font-medium">{categoryName(c)}</span>
          <span className="num shrink-0 font-semibold">
            {money(c.amount)} <span className="text-xs font-normal text-muted">{currency}</span>
          </span>
        </span>
        <span className="mt-1.5 flex items-center gap-2.5">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
            <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${c.percentage}%`, background: color }} />
          </span>
          <span className="num w-12 text-right text-xs text-muted">{percent(c.percentage)}</span>
        </span>
      </span>
      <ChevronDown className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""} ${expandable ? "text-muted" : "invisible"}`} />
    </>
  );
  const rowClass = "flex w-full items-center gap-3 py-3 text-left";

  return (
    <li>
      {expandable ? (
        <button onClick={() => setOpen(!open)} aria-expanded={open} className={rowClass}>
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
      {open && (
        <ul className="pb-2 pl-12 text-sm">
          {subs.map((s) => (
            <li key={s.subcategoryId ?? "none"} className="flex items-baseline gap-3 py-1.5 pr-7">
              <span className="min-w-0 flex-1 truncate text-cream/80">{s.name ?? "Sin subcategoría"}</span>
              <span className="num">{money(s.amount)}</span>
              <span className="num w-12 text-right text-xs text-muted">{percent(s.percentage)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Barra desde el centro: a la derecha si el valor es positivo y a la izquierda si es negativo. */
function CenterBar({ value, max, good }: { value: number; max: number; good: boolean }) {
  return (
    <span aria-hidden className="relative mt-1.5 block h-2">
      <span className="absolute inset-y-0 left-1/2 w-px bg-faint" />
      {value !== 0 && (
        <span
          className={`absolute inset-y-0 ${good ? "bg-income" : "bg-expense"} ${value > 0 ? "left-1/2 ml-0.5 rounded-r-[4px]" : "right-1/2 mr-0.5 rounded-l-[4px]"}`}
          style={{ width: `calc(${(Math.abs(value) / max) * 50}% - 2px)`, minWidth: 2 }}
        />
      )}
    </span>
  );
}

/**
 * En qué cuentas ha acabado el ahorro del periodo (o de cuáles ha salido el dinero): saldo inicial y final de cada
 * cuenta que cambió, con el final en verde si subió y en naranja si bajó. Al tocar una se ve por qué.
 */
function AccountChanges({ accounts, net }: { accounts: OverviewAccount[]; net: number }) {
  // Solo las cuentas cuyo saldo cambió: las demás no explican dónde está el ahorro.
  const changed = accounts.filter((a) => a.change !== 0);
  if (changed.length === 0) return null;
  const idle = accounts.length - changed.length;
  const total = Math.round(changed.reduce((acc, a) => acc + a.change, 0) * 100) / 100;

  return (
    <Card title={net < 0 ? "De qué cuentas ha salido" : "Dónde está tu ahorro"}>
      <p className="num flex flex-wrap gap-x-3 text-sm text-muted">
        <span>
          Ahorro <span className="font-semibold text-cream">{signed(net)}</span>
        </span>
        {total !== net && (
          <span>
            Cambio del saldo <span className="font-semibold text-cream">{signed(total)}</span>
          </span>
        )}
      </p>
      {/* border-separate: con border-collapse las celdas no admiten esquinas redondeadas. */}
      <table className="-mx-2 mt-3 w-[calc(100%+1rem)] border-separate border-spacing-0 text-sm" data-testid="account-changes">
        <thead className="text-xs text-muted">
          <tr>
            <th className="border-b border-line px-2 py-2 text-left font-medium">Cuenta</th>
            <th className="border-b border-line px-2 py-2 text-left font-medium">Saldo al inicio → al final</th>
            <th className="border-b border-line px-2 py-2 text-right font-medium">Cambio</th>
          </tr>
        </thead>
        <tbody>
          {changed.map((a) => (
            <AccountChangeRow key={a.accountId} account={a} />
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th className="px-2 pt-2.5 text-left font-semibold" colSpan={2}>
              Total
            </th>
            <td className="num px-2 pt-2.5 text-right font-semibold">{signed(total)}</td>
          </tr>
        </tfoot>
      </table>
      {idle > 0 && (
        <p className="mt-2 text-xs text-muted">
          {idle === 1 ? "1 cuenta sin cambios" : `${idle} cuentas sin cambios`} en el periodo
        </p>
      )}
    </Card>
  );
}

function AccountChangeRow({ account: a }: { account: OverviewAccount }) {
  const { byId } = useAccounts();
  const [open, setOpen] = useState(false);
  const view = byId.get(a.accountId);
  // Abierta, la fila y su desglose forman una sola tarjeta: mismo fondo y esquinas redondeadas por fuera.
  const cell = open ? "bg-surface-2" : "border-b border-line";
  return (
    <>
      <tr className="align-top">
        <td className={`py-2.5 pr-2 pl-2 ${cell} ${open ? "rounded-tl-xl" : ""}`}>
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex max-w-full items-center gap-2 text-left">
            <IconBadge icon={view?.icon ?? "archive"} color={view?.color ?? NEUTRAL} size="xs" />
            <span className="min-w-0">
              {a.name}
              {!a.isActive && <span className="text-xs text-muted"> · cerrada</span>}
            </span>
            <ChevronDown className={`size-3.5 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        </td>
        {/* Si no cabe en una línea, el saldo final pasa debajo. */}
        <td className={`num px-2 py-2.5 ${cell}`}>
          <span className="whitespace-nowrap text-cream/80">{money(a.openingBalance)} →</span>{" "}
          <span className={`font-semibold whitespace-nowrap ${a.change > 0 ? "text-income" : "text-expense"}`}>
            {money(a.closingBalance)}
          </span>
        </td>
        <td className={`num py-2.5 pr-2 pl-2 text-right font-semibold whitespace-nowrap ${cell} ${open ? "rounded-tr-xl" : ""}`}>
          {signed(a.change)}
        </td>
      </tr>
      {open && (
        <>
          <tr>
            <td colSpan={3} className="rounded-b-xl bg-surface-2 px-3 pb-3">
              <div className="border-t border-line pt-2" data-testid="account-detail">
                <BalanceSteps summary={a} showFinal />
              </div>
            </td>
          </tr>
          <tr aria-hidden>
            <td colSpan={3} className="h-2 border-b border-line" />
          </tr>
        </>
      )}
    </>
  );
}

/** Barras desde el centro: a la derecha lo que sube y a la izquierda lo que baja. */
function Changes({ categories, goodUp }: { categories: OverviewCategory[]; goodUp: boolean }) {
  const max = Math.max(...categories.map((c) => Math.abs(c.change!.amount)));
  return (
    <ul className="flex flex-col gap-3.5 pt-1">
      {categories.map((c) => {
        const { amount, percentage } = c.change!;
        const up = amount > 0;
        return (
          <li key={c.categoryId ?? "none"}>
            <p className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate">{categoryName(c)}</span>
              <span className="num shrink-0 font-semibold">
                {signed(amount)}{" "}
                <span className="text-xs font-normal text-muted">
                  {percentage === null ? "antes 0" : `${up ? "▲" : "▼"} ${percent(Math.abs(percentage))}`}
                </span>
              </span>
            </p>
            <CenterBar value={amount} max={max} good={up === goodUp} />
          </li>
        );
      })}
    </ul>
  );
}

/** Los mismos datos de los gráficos en una tabla. */
function DataTable({ data }: { data: Overview }) {
  return (
    <details className="group rounded-2xl bg-surface p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
        Ver los datos en una tabla
        <ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3 overflow-x-auto">
        <table className="num w-full text-right text-xs">
          <thead className="text-muted">
            <tr>
              <th className="py-1.5 pr-3 text-left font-medium">Fecha</th>
              <th className="px-2 font-medium">Ingresos</th>
              <th className="px-2 font-medium">Gastos</th>
              <th className="pl-2 font-medium">Saldo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.series.map((p) => (
              <tr key={p.period}>
                <td className="py-1.5 pr-3 text-left whitespace-nowrap">{pointLabel(p.period)}</td>
                <td className="px-2">{money(p.income)}</td>
                <td className="px-2">{money(p.expenses)}</td>
                <td className="pl-2">{p.closingBalance === null ? "—" : money(p.closingBalance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
