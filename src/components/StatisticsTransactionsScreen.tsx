"use client";

import { Inbox } from "lucide-react";
import { useMemo, useRef } from "react";
import { dayGroupKey, dayLabel, money } from "@/lib/format";
import { useAccounts, useCategories, useTabScroll, useTransactions } from "@/lib/hooks";
import { pointRange } from "@/lib/period";
import type { Transaction, TxType } from "@/lib/types";
import { FixedScreen } from "./AppShell";
import { pointLabel } from "./StatisticsCharts";
import { TxRow } from "./TxRow";
import { BackHeader, EmptyState, Spinner } from "./ui";

/** Ruta de los movimientos de una barra de Estadísticas. `period`: "2026-12" o "2026-12-01". */
export function statisticsMovementsHref(period: string, type: TxType, accountId?: string): string {
  const sp = new URLSearchParams({ periodo: period, tipo: type === "INCOME" ? "ingresos" : "gastos" });
  if (accountId) sp.set("cuenta", accountId);
  return `/estadisticas/movimientos?${sp}`;
}

const sum = (txs: Transaction[]) => txs.reduce((acc, t) => acc + t.amount, 0);

/** Ingresos o gastos del día o mes elegido en el gráfico, clasificados o no: suman lo mismo que su barra. */
export function StatisticsTransactionsScreen({ period, type, accountId }: { period: string; type: TxType; accountId?: string }) {
  const { byId: categoriesById } = useCategories();
  const { byId: accountsById } = useAccounts();
  const range = pointRange(period);
  const { data, error, isLoading } = useTransactions(
    range && { from: range.from.toISOString(), to: range.to.toISOString(), type, accountId },
  );

  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    const sorted = [...(data ?? [])].sort((a, b) => +new Date(b.transactionDate) - +new Date(a.transactionDate));
    for (const t of sorted) {
      const k = dayGroupKey(t.transactionDate);
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    return [...map.values()];
  }, [data]);

  const listRef = useRef<HTMLDivElement>(null);
  const { leaveOnLink } = useTabScroll(
    "estadisticas-movimientos",
    listRef,
    JSON.stringify([period, type, accountId]),
    data !== undefined,
  );

  const count = data?.length ?? 0;
  const account = accountId ? (accountsById.get(accountId)?.name ?? "Cuenta") : "Todas las cuentas";

  return (
    <FixedScreen
      toggle={false}
      listRef={listRef}
      onListClickCapture={leaveOnLink}
      header={
        <div className="border-b border-line pb-3">
          <BackHeader title={type === "INCOME" ? "Ingresos" : "Gastos"} backHref="/estadisticas" />
          <div className="rounded-2xl bg-surface p-4">
            <p className="truncate text-sm text-cream/70">
              {range ? pointLabel(period) : "Periodo no válido"} · {account}
            </p>
            <p className="num text-2xl font-semibold" data-testid="movements-total">
              {data ? money(sum(data)) : "—"} <span className="text-sm font-medium text-muted">EUR</span>
            </p>
            <p className="text-xs text-muted">
              {count} {count === 1 ? "movimiento" : "movimientos"}
            </p>
          </div>
        </div>
      }
    >
      {isLoading ? (
        <div className="grid place-items-center py-14">
          <Spinner />
        </div>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<Inbox className="size-6" />}
          title={error ? "No se pudieron cargar los movimientos" : "Sin movimientos en este periodo"}
          text={error instanceof Error ? error.message : undefined}
        />
      ) : (
        groups.map((group) => (
          <section key={dayGroupKey(group[0].transactionDate)} className="mt-3">
            <div className="flex items-center justify-between py-2 text-xs">
              <span className="font-semibold tracking-wide text-cream/70">{dayLabel(group[0].transactionDate)}</span>
              <span className="num text-faint">{money(sum(group))} EUR</span>
            </div>
            <div className="divide-y divide-line">
              {group.map((t) => (
                <TxRow
                  key={t.id}
                  tx={t}
                  category={t.categoryId ? categoriesById.get(t.categoryId) : undefined}
                  account={accountsById.get(t.accountId)}
                />
              ))}
            </div>
          </section>
        ))
      )}
    </FixedScreen>
  );
}
