export type TxType = "EXPENSE" | "INCOME";
export type MovementType = "OPENING" | "ADJUSTMENT" | "TRANSFER" | "CLOSING";
export type TxStatus = "UNCLASSIFIED" | "CLASSIFIED";
export type TxSource = "MANUAL" | "APPLE_PAY" | "MBWAY" | "REVOLUT" | "BANK" | "OTHER";
export type AccountType = "BANK" | "CASH" | "CARD" | "WALLET" | "SAVINGS" | "OTHER";
export type CategoryKind = "EXPENSE" | "INCOME";

export type UserRole = "USER" | "ADMIN";

export interface User {
  id: string;
  email: string;
  name: string;
  /** ADMIN puede crear invitaciones. */
  role?: UserRole;
  /** Día en que empieza cada mes (el de cobro), de 1 a 28. 1 = meses del calendario. */
  monthStartDay?: number;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  /** Saldo actual. Lo mantiene el backend con cada gasto, ingreso, transferencia o ajuste. */
  balance: number;
  isActive: boolean;
  /** false: no aparece en el selector de cuentas de la pantalla principal. */
  visibleInList: boolean;
  /** false: su saldo no se suma al balance total. */
  balanceVisible: boolean;
  icon?: string | null;
  color?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  /** Gasto o ingreso. Las subcategorías heredan el de su categoría. */
  type?: CategoryKind;
  icon?: string | null;
  color?: string | null;
  userId?: string | null;
  parentId?: string | null;
  subcategories?: Category[];
}

export interface Transaction {
  id: string;
  accountId: string;
  accountName?: string;
  categoryId?: string;
  categoryName?: string;
  subcategoryId?: string;
  subcategoryName?: string;
  amount: number;
  currency: string;
  type: TxType;
  status: TxStatus;
  source: TxSource;
  merchant?: string;
  description?: string;
  transactionDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface OverviewChange {
  amount: number;
  /** null si el valor anterior es 0. */
  percentage: number | null;
}

export interface OverviewSummary {
  openingBalance: number;
  /** openingBalance + income - expenses + transfersIn - transfersOut + adjustments + openings. */
  closingBalance: number;
  income: number;
  expenses: number;
  net: number;
  /** Solo con una cuenta: entre todas las cuentas las transferencias se anulan. */
  transfersIn: number;
  transfersOut: number;
  /** Con signo. */
  adjustments: number;
  openings: number;
  transactionCount: number;
}

export interface OverviewPoint {
  /** YYYY-MM-DD o YYYY-MM, según groupBy. */
  period: string;
  income: number;
  expenses: number;
  /** null si el día o mes aún no ha empezado. */
  closingBalance: number | null;
}

interface OverviewShare {
  /** null: sin clasificar o sin subcategoría. */
  name: string | null;
  amount: number;
  percentage: number;
  previousAmount: number | null;
  change: OverviewChange | null;
}

export interface OverviewSubcategory extends OverviewShare {
  subcategoryId: string | null;
}

export interface OverviewCategory extends OverviewShare {
  type: TxType;
  categoryId: string | null;
  subcategories: OverviewSubcategory[];
}

/** Una cuenta en el periodo. Aquí sí cuentan las transferencias entre cuentas propias. */
export interface OverviewAccount extends Omit<OverviewSummary, "transactionCount"> {
  accountId: string;
  name: string;
  isActive: boolean;
  /** closingBalance - openingBalance. */
  change: number;
}

/** GET /statistics/overview: siempre con los valores reales, aunque una cuenta tenga el balance oculto. */
export interface Overview {
  currency: string;
  summary: OverviewSummary;
  comparison: {
    summary: OverviewSummary;
    changes: { income: OverviewChange; expenses: OverviewChange; net: OverviewChange };
  } | null;
  series: OverviewPoint[];
  categories: OverviewCategory[];
  /** De mayor a menor cambio. null si se consulta una sola cuenta. */
  accounts: OverviewAccount[] | null;
}

export interface OverviewQuery {
  from: string;
  to: string;
  compareFrom: string;
  compareTo: string;
  accountId?: string;
  groupBy: "day" | "month";
  timeZone: string;
  /** Día en que empieza cada mes de la serie con groupBy "month". */
  monthStartDay: number;
}

export interface Dashboard {
  totalBalance: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  unclassifiedCount: number;
}

export interface TxFilters {
  accountId?: string;
  categoryId?: string;
  status?: TxStatus;
  type?: TxType;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface TxInput {
  accountId: string;
  amount: number;
  type: TxType;
  currency?: string;
  merchant?: string;
  description?: string;
  categoryId?: string | null;
  subcategoryId?: string | null;
  transactionDate: string;
}

export interface Movement {
  id: string;
  type: MovementType;
  /** OPENING y TRANSFER: positivo. ADJUSTMENT: con signo. CLOSING: siempre 0. */
  amount: number;
  currency: string;
  /** Cuenta afectada. En una transferencia, la cuenta de origen. */
  account: { id: string; name: string };
  /** Solo en transferencias: cuenta de destino. */
  toAccount?: { id: string; name: string };
  balanceBefore?: number;
  balanceAfter?: number;
  note?: string;
  movementDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface MovementFilters {
  accountId?: string;
  type?: MovementType;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export type IntegrationType = "NOTIFICATION" | "MANUAL";

/** Token con el que una notificación del banco (o un envío manual) crea import events. */
export interface Integration {
  id: string;
  name: string;
  type: IntegrationType;
  accountId?: string | null;
  /** Solo NOTIFICATION: frases separadas por "," que marcan el mensaje como gasto o ingreso. */
  expenseWords?: string | null;
  incomeWords?: string | null;
  isActive: boolean;
  lastUsedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Import events recibidos con esta integración. */
  importEventsCount?: number;
  /** Solo al crearla: el backend no lo vuelve a devolver. */
  plainToken?: string;
}

export type InvitationStatus = "PENDING" | "USED" | "EXPIRED" | "REVOKED";

/** Código que un ADMIN genera para que alguien pueda registrarse. */
export interface Invitation {
  id: string;
  /** Si existe, solo ese email puede usar el código. */
  email?: string | null;
  role: UserRole;
  status: InvitationStatus;
  expiresAt: string;
  usedAt?: string | null;
  usedByEmail?: string | null;
  revokedAt?: string | null;
  createdAt: string;
  /** Solo al crearla: el backend no lo vuelve a devolver. */
  code?: string;
}
