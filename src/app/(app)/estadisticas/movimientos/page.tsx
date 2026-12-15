import { StatisticsTransactionsScreen } from "@/components/StatisticsTransactionsScreen";

/** Movimientos de una barra de Estadísticas. Se abre desde el gráfico, no está en el menú. */
export default async function StatisticsTransactionsPage({ searchParams }: PageProps<"/estadisticas/movimientos">) {
  const { periodo, tipo, cuenta } = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return (
    <StatisticsTransactionsScreen
      period={one(periodo) ?? ""}
      type={one(tipo) === "ingresos" ? "INCOME" : "EXPENSE"}
      accountId={one(cuenta)}
    />
  );
}
