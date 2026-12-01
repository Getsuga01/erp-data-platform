"use client";

// Componentes compartilhados da ERP Data Platform.

import * as React from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  Info,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { brl, int, num } from "@/lib/client/dataplatform";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

// ---------------------------------------------------------------------------
// Paleta dos gráficos (recharts)
// ---------------------------------------------------------------------------

// Cores dos gráficos vêm dos tokens de globals.css: o recharts emite var() como
// atributo SVG e o navegador resolve, então os gráficos acompanham o tema.
export const CHART_COLORS = {
  emerald: "var(--chart-emerald)",
  teal: "var(--chart-teal)",
  amber: "var(--chart-amber)",
  amberDark: "var(--chart-amber-dark)",
  rose: "var(--chart-rose)",
  zinc400: "var(--chart-axis)",
  zinc500: "var(--chart-axis-muted)",
  grid: "var(--chart-grid)",
  cursor: "var(--chart-cursor)",
} as const;

// ---------------------------------------------------------------------------
// SectionCard
// ---------------------------------------------------------------------------

export function SectionCard({
  title,
  description,
  icon: Icon,
  action,
  children,
  className,
  contentClassName,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <Card className={cn("gap-4 py-5", className)}>
      <CardHeader className="px-5">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          {Icon ? (
            <Icon className="size-4 text-emerald-500 dark:text-emerald-400" aria-hidden />
          ) : null}
          {title}
        </CardTitle>
        {description ? (
          <CardDescription className="text-xs leading-relaxed">
            {description}
          </CardDescription>
        ) : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent className={cn("px-5", contentClassName)}>{children}</CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// KpiCard
// ---------------------------------------------------------------------------

export function KpiCard({
  label,
  value,
  icon: Icon,
  delta,
  deltaLabel,
  sub,
  tooltip,
  valueClassName,
}: {
  label: string;
  value: React.ReactNode;
  icon: LucideIcon;
  delta?: number | null;
  deltaLabel?: string;
  sub?: React.ReactNode;
  tooltip?: React.ReactNode;
  valueClassName?: string;
}) {
  const deltaPositive = (delta ?? 0) >= 0;
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm transition-colors hover:border-zinc-700 dark:hover:border-zinc-700">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            aria-hidden
          >
            <Icon className="size-4" />
          </span>
          <span className="truncate text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {label}
          </span>
        </div>
        {tooltip ? (
          <Tooltip>
            <TooltipTrigger
              className="text-muted-foreground/70 transition-colors hover:text-foreground"
              aria-label="Mais informações"
            >
              <Info className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent className="max-w-56 text-left leading-relaxed">
              {tooltip}
            </TooltipContent>
          </Tooltip>
        ) : null}
      </div>
      <div
        className={cn(
          "mt-3 truncate text-2xl font-semibold tracking-tight tabular-nums",
          valueClassName
        )}
      >
        {value}
      </div>
      <div className="mt-1.5 flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        {delta != null ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium tabular-nums",
              deltaPositive
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
            )}
          >
            {deltaPositive ? (
              <TrendingUp className="size-3" aria-hidden />
            ) : (
              <TrendingDown className="size-3" aria-hidden />
            )}
            {deltaPositive ? "+" : ""}
            {delta.toFixed(1).replace(".", ",")}%
          </span>
        ) : null}
        {deltaLabel ? <span>{deltaLabel}</span> : null}
        {sub}
      </div>
    </div>
  );
}

export function KpiSkeletonRow({ count = 5 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5"
      aria-hidden
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2">
            <Skeleton className="size-8 rounded-lg" />
            <Skeleton className="h-3 w-20" />
          </div>
          <Skeleton className="mt-4 h-7 w-28" />
          <Skeleton className="mt-2 h-3 w-16" />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Badges de status
// ---------------------------------------------------------------------------

const STATUS_STYLES: Record<string, { cls: string; dot: string }> = {
  sucesso: {
    cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    dot: "bg-emerald-500",
  },
  ativo: {
    cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    dot: "bg-emerald-500",
  },
  falha: {
    cls: "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400",
    dot: "bg-rose-500",
  },
  executando: {
    cls: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
    dot: "animate-pulse bg-amber-500",
  },
  pendente: {
    cls: "border-zinc-700 bg-zinc-800/50 text-zinc-400",
    dot: "bg-zinc-500",
  },
};

export function StatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status.toLowerCase()] ?? STATUS_STYLES.pendente;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize",
        style.cls
      )}
    >
      <span className={cn("size-1.5 rounded-full", style.dot)} aria-hidden />
      {status}
    </span>
  );
}

export function EstrategiaBadge({ estrategia }: { estrategia: string }) {
  const incremental = estrategia === "incremental";
  return (
    <Badge
      variant="outline"
      className={cn(
        "text-[11px]",
        incremental
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          : "border-zinc-700 bg-zinc-800/40 text-zinc-400"
      )}
    >
      {incremental ? "carga incremental" : "carga full"}
    </Badge>
  );
}

export function Chip({
  children,
  className,
  mono,
}: {
  children: React.ReactNode;
  className?: string;
  mono?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border bg-zinc-800/40 px-2 py-1 text-xs text-zinc-300 dark:bg-zinc-800/40",
        mono && "font-mono text-[11px]",
        className
      )}
    >
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// CodeBlock com highlight leve + copiar
// ---------------------------------------------------------------------------

interface Token {
  text: string;
  cls?: string;
}

function tokenize(
  code: string,
  re: RegExp,
  resolve: (m: RegExpExecArray) => string | undefined
): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  re.lastIndex = 0;
  while ((m = re.exec(code)) !== null) {
    if (m.index > last) tokens.push({ text: code.slice(last, m.index) });
    tokens.push({ text: m[0], cls: resolve(m) });
    last = m.index + m[0].length;
    if (m[0].length === 0) re.lastIndex++;
  }
  if (last < code.length) tokens.push({ text: code.slice(last) });
  return tokens;
}

const JSON_RE =
  /("(?:\\.|[^"\\])*")(\s*:)|("(?:\\.|[^"\\])*")|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|(\btrue\b|\bfalse\b|\bnull\b)/g;

const SQL_RE =
  /('(?:''|[^'])*')|(--[^\n]*)|(\b\d+(?:\.\d+)?\b)|(\b(?:SELECT|FROM|WHERE|JOIN|LEFT|RIGHT|INNER|OUTER|FULL|CROSS|ON|GROUP\s+BY|ORDER\s+BY|LIMIT|OFFSET|AS|AND|OR|NOT|NULL|IS|IN|LIKE|BETWEEN|CASE|WHEN|THEN|ELSE|END|DISTINCT|HAVING|UNION|ALL|WITH|DESC|ASC|COUNT|SUM|AVG|MIN|MAX|ROUND|CAST|DATE|NOW)\b)/gi;

const CODE_RE =
  /(\/\/[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\.T\.|\.F\.)|(\b\d+(?:\.\d+)?\b)|(\b(?:WSRESTFUL|WSMETHOD|WSERVICE|BeginSql|EndSql|Local|Public|Private|Static|If|ElseIf|Else|EndIf|Do|While|EndDo|For|Next|Return|Function|Class|Method|Data|EndClass|Constructor|Self|Nil|Include|ConOut|FWRest|FWJsonDeserialize|DBUseArea|SetRestFault|Title|Description|ParamType)\b)/g;

function highlight(code: string, lang: "json" | "sql" | "code"): Token[] {
  if (lang === "json") {
    return tokenize(code, JSON_RE, (m) => {
      if (m[1] && m[2]) return "text-zinc-200";
      if (m[1]) return "text-emerald-400";
      if (m[3]) return "text-emerald-400";
      if (m[4]) return "text-amber-400";
      return "text-teal-400";
    });
  }
  if (lang === "sql") {
    return tokenize(code, SQL_RE, (m) => {
      if (m[1]) return "text-amber-400";
      if (m[2]) return "text-zinc-500 italic";
      if (m[3]) return "text-amber-300";
      return "text-teal-400";
    });
  }
  return tokenize(code, CODE_RE, (m) => {
    if (m[1]) return "text-zinc-500 italic";
    if (m[2]) return "text-emerald-400";
    if (m[3]) return "text-teal-400";
    if (m[4]) return "text-amber-400";
    return "text-teal-400";
  });
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement("textarea");
      el.value = text;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
      return true;
    } catch {
      return false;
    }
  }
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn(
        "h-7 gap-1.5 px-2 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200",
        copied && "text-emerald-400 hover:text-emerald-400"
      )}
      aria-label={copied ? "Copiado" : (label ?? "Copiar")}
      onClick={async () => {
        const ok = await copyText(text);
        if (ok) {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        }
      }}
    >
      {copied ? (
        <Check className="size-3.5" aria-hidden />
      ) : (
        <Copy className="size-3.5" aria-hidden />
      )}
      {label ? (copied ? "Copiado" : label) : null}
    </Button>
  );
}

export function CodeBlock({
  code,
  title,
  lang = "code",
  className,
  maxHeight = "max-h-96",
  actions,
}: {
  code: string;
  title?: React.ReactNode;
  lang?: "json" | "sql" | "code";
  className?: string;
  maxHeight?: string;
  actions?: React.ReactNode;
}) {
  const tokens = React.useMemo(() => highlight(code, lang), [code, lang]);
  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-zinc-800 bg-[var(--code-bg)]",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-3 py-1.5">
        <span className="truncate font-mono text-[11px] text-zinc-500">
          {title}
        </span>
        <div className="flex items-center gap-1">
          {actions}
          <CopyButton text={code} />
        </div>
      </div>
      <pre
        className={cn(
          "scrollbar-thin overflow-auto p-3 font-mono text-[12.5px] leading-relaxed text-zinc-300",
          maxHeight
        )}
      >
        <code>
          {tokens.map((t, i) =>
            t.cls ? (
              <span key={i} className={t.cls}>
                {t.text}
              </span>
            ) : (
              <React.Fragment key={i}>{t.text}</React.Fragment>
            )
          )}
        </code>
      </pre>
    </div>
  );
}

// ---------------------------------------------------------------------------
// DataTable genérica
// ---------------------------------------------------------------------------

export interface DataColumn<T> {
  key: string;
  label: React.ReactNode;
  /** Nome acessível quando a coluna não tem rótulo visível (ex.: coluna de ações). */
  srLabel?: string;
  align?: "left" | "right" | "center";
  mono?: boolean;
  className?: string;
  render?: (row: T, index: number) => React.ReactNode;
}

export function DataTable<T extends object>({
  columns,
  rows,
  emptyMessage = "Nenhum registro.",
  maxHeight,
  className,
  isExpanded,
  renderExpanded,
}: {
  columns: DataColumn<T>[];
  rows: T[];
  emptyMessage?: string;
  maxHeight?: string;
  className?: string;
  isExpanded?: (row: T, index: number) => boolean;
  renderExpanded?: (row: T, index: number) => React.ReactNode;
}) {
  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </p>
    );
  }
  return (
    <div
      className={cn(
        "scrollbar-thin overflow-auto rounded-lg border",
        maxHeight,
        className
      )}
    >
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-card">
          <TableRow className="hover:bg-transparent">
            {columns.map((c) => (
              <TableHead
                key={c.key}
                className={cn(
                  "h-9 bg-card px-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground",
                  c.align === "right" && "text-right",
                  c.align === "center" && "text-center",
                  c.className
                )}
              >
                {c.label || <span className="sr-only">{c.srLabel ?? "Ações"}</span>}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <React.Fragment key={i}>
              <TableRow className="border-zinc-800/70">
                {columns.map((c) => (
                  <TableCell
                    key={c.key}
                    className={cn(
                      "px-3 text-[13px]",
                      c.align === "right" && "text-right tabular-nums",
                      c.align === "center" && "text-center",
                      c.mono && "font-mono text-[12px]",
                      c.className
                    )}
                  >
                    {c.render
                      ? c.render(row, i)
                      : String((row as Record<string, unknown>)[c.key] ?? "—")}
                  </TableCell>
                ))}
              </TableRow>
              {isExpanded?.(row, i) && renderExpanded ? (
                <TableRow className="border-zinc-800/70 hover:bg-transparent">
                  <TableCell colSpan={columns.length} className="p-3">
                    {renderExpanded(row, i)}
                  </TableCell>
                </TableRow>
              ) : null}
            </React.Fragment>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tabela de resultado SQL (detecção de moeda)
// ---------------------------------------------------------------------------

const CURRENCY_COL_RE = /(receita|valor|margem|custo|saldo)/i;
const NON_CURRENCY_COL_RE = /(pct|percent|percentual|qtd|quantidade|codigo|código|numero|número|itens|count|titulos|títulos)/i;

function isCurrencyColumn(col: string): boolean {
  return CURRENCY_COL_RE.test(col) && !NON_CURRENCY_COL_RE.test(col);
}

export function formatSqlCell(col: string, value: unknown): React.ReactNode {
  if (value == null) return <span className="text-muted-foreground">—</span>;
  if (typeof value === "number") {
    if (isCurrencyColumn(col)) return brl(value);
    if (Number.isInteger(value)) return int(value);
    return num(value);
  }
  if (typeof value === "boolean") {
    return value ? (
      <span className="text-emerald-500 dark:text-emerald-400">sim</span>
    ) : (
      <span className="text-zinc-500">não</span>
    );
  }
  return String(value);
}

export function SqlResultTable({
  colunas,
  linhas,
  maxHeight = "max-h-96",
}: {
  colunas: string[];
  linhas: Record<string, unknown>[];
  maxHeight?: string;
}) {
  if (colunas.length === 0 || linhas.length === 0) {
    return (
      <p className="py-4 text-center text-sm text-muted-foreground">
        A consulta não retornou linhas.
      </p>
    );
  }
  return (
    <div
      className={cn(
        "scrollbar-thin overflow-auto rounded-lg border",
        maxHeight
      )}
    >
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-card">
          <TableRow className="hover:bg-transparent">
            {colunas.map((c) => (
              <TableHead
                key={c}
                className={cn(
                  "h-9 bg-card px-3 font-mono text-[11px] font-medium uppercase tracking-wider text-muted-foreground",
                  isCurrencyColumn(c) ? "text-right" : "text-left"
                )}
              >
                {c}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {linhas.map((row, i) => (
            <TableRow key={i} className="border-zinc-800/70">
              {colunas.map((c) => {
                const value = row[c];
                const numeric = typeof value === "number";
                return (
                  <TableCell
                    key={c}
                    className={cn(
                      "px-3 text-[13px]",
                      numeric && "text-right tabular-nums",
                      !numeric && !isCurrencyColumn(c) && "whitespace-nowrap"
                    )}
                  >
                    {formatSqlCell(c, value)}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Barra proporcional
// ---------------------------------------------------------------------------

export function BarraProporcional({
  pct,
  className,
  barClassName,
}: {
  pct: number;
  className?: string;
  barClassName?: string;
}) {
  const width = Math.min(100, Math.max(1.5, pct));
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-zinc-800", className)}
      role="presentation"
    >
      <div
        className={cn(
          "h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400",
          barClassName
        )}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Estados vazios / erro
// ---------------------------------------------------------------------------

export function EmptyState({
  icon: Icon = Database,
  title,
  description,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-10 text-center">
      <Icon className="size-6 text-muted-foreground" aria-hidden />
      <p className="text-sm font-medium text-muted-foreground">{title}</p>
      {description ? (
        <p className="max-w-sm text-xs text-muted-foreground/70">{description}</p>
      ) : null}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-rose-500/30 bg-rose-500/5 p-4">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-500" aria-hidden />
      <div className="flex-1">
        <p className="text-sm font-medium text-rose-600 dark:text-rose-400">
          Erro ao carregar dados
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{message}</p>
      </div>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry} className="h-7 text-xs">
          Tentar de novo
        </Button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Skeletons utilitários
// ---------------------------------------------------------------------------

export function ChartSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("flex h-64 items-end gap-1.5 px-1", className)} aria-hidden>
      {[42, 58, 50, 66, 61, 74, 70, 82, 77, 90, 96, 30].map((h, i) => (
        <div key={i} className="flex-1">
          <Skeleton style={{ height: `${h}%` }} className="w-full rounded-t-sm" />
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-hidden>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-4">
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-2 w-1/2" />
          </div>
          <Skeleton className="h-3.5 w-20" />
        </div>
      ))}
    </div>
  );
}
