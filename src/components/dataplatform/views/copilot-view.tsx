"use client";

// Copiloto de Dados — chat text-to-SQL com IA sobre o warehouse.

import * as React from "react";
import {
  AlertTriangle,
  BrainCircuit,
  Loader2,
  Send,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";

import {
  CodeBlock,
  SqlResultTable,
} from "@/components/dataplatform/bits";
import AiSettingsCard from "@/components/dataplatform/ai-settings";
import {
  DataApi,
  int,
  isAssistantOk,
  msFmt,
} from "@/lib/client/dataplatform";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface ResultadoConsulta {
  colunas: string[];
  linhas: Record<string, unknown>[];
  rowcount: number;
  ms: number;
}

interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  text?: string;
  sql?: string;
  result?: ResultadoConsulta;
  erroExecucao?: string;
  error?: string;
  ia?: string;
}

const SUGESTOES = [
  "Receita por mês nos últimos 12 meses",
  "Top 5 clientes por receita no ano",
  "Total em atraso e quantidade de títulos vencidos",
  "Margem média por categoria de produto",
  "Quantos títulos vencem nos próximos 30 dias?",
];

function ThinkingIndicator() {
  return (
    <div className="flex items-center gap-1.5" aria-label="Assistente pensando">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="thinking-dot size-1.5 rounded-full bg-emerald-500"
          style={{ animationDelay: `${i * 0.18}s` }}
        />
      ))}
    </div>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="flex max-w-[85%] items-start gap-2.5">
        <div className="rounded-xl rounded-tr-sm border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-foreground">
          {text}
        </div>
        <span
          className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-zinc-400"
          aria-hidden
        >
          <User className="size-3.5" />
        </span>
      </div>
    </div>
  );
}

function AssistantBubble({ msg }: { msg: ChatMessage }) {
  return (
    <div className="flex justify-start">
      <div className="flex max-w-[92%] items-start gap-2.5 sm:max-w-[85%]">
        <span
          className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500 dark:text-emerald-400"
          aria-hidden
        >
          <Sparkles className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1 space-y-2.5 rounded-xl rounded-tl-sm border border-zinc-800 bg-zinc-900 px-3.5 py-2.5">
          {msg.error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/5 p-2.5"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-500" aria-hidden />
              <div>
                <p className="text-[13px] font-medium text-rose-600 dark:text-rose-400">
                  Não consegui responder agora
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{msg.error}</p>
              </div>
            </div>
          ) : null}

          {msg.erroExecucao ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
              <div>
                <p className="text-[13px] font-medium text-amber-600 dark:text-amber-400">
                  O SQL foi gerado, mas a execução falhou
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {msg.erroExecucao}
                </p>
              </div>
            </div>
          ) : null}

          {msg.text ? (
            <div className="space-y-1">
              <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-zinc-200">
                {msg.text}
              </p>
              {msg.ia ? (
                <p className="font-mono text-[10px] text-muted-foreground">via {msg.ia}</p>
              ) : null}
            </div>
          ) : null}

          {msg.sql ? (
            <CodeBlock code={msg.sql} lang="sql" title="SQL gerado pela IA" maxHeight="max-h-56" />
          ) : null}

          {msg.result ? (
            <div className="space-y-2">
              <Badge
                variant="outline"
                className="border-zinc-700 bg-zinc-800/40 text-[11px] tabular-nums text-zinc-300"
              >
                {int(msg.result.rowcount)} {msg.result.rowcount === 1 ? "linha" : "linhas"} ·{" "}
                {msFmt(msg.result.ms)}
              </Badge>
              <SqlResultTable
                colunas={msg.result.colunas}
                linhas={msg.result.linhas}
                maxHeight="max-h-64"
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function CopilotView() {
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [pergunta, setPergunta] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const nextId = React.useRef(1);

  React.useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  const enviar = React.useCallback(
    async (texto?: string) => {
      const q = (texto ?? pergunta).trim();
      if (!q || loading) return;
      setPergunta("");
      setMessages((m) => [...m, { id: nextId.current++, role: "user", text: q }]);
      setLoading(true);
      try {
        const r = await DataApi.assistant(q);
        if (isAssistantOk(r)) {
          setMessages((m) => [
            ...m,
            {
              id: nextId.current++,
              role: "assistant",
              text: r.resposta,
              sql: r.sql,
              ia: r.ia,
              result: {
                colunas: r.colunas,
                linhas: r.linhas,
                rowcount: r.rowcount,
                ms: r.ms,
              },
            },
          ]);
        } else {
          setMessages((m) => [
            ...m,
            {
              id: nextId.current++,
              role: "assistant",
              sql: r.sql,
              erroExecucao: r.erroExecucao,
            },
          ]);
        }
      } catch (e) {
        setMessages((m) => [
          ...m,
          {
            id: nextId.current++,
            role: "assistant",
            error: (e as Error).message,
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, pergunta]
  );

  return (
    <div className="mx-auto flex h-[calc(100dvh-15.5rem)] min-h-[460px] w-full max-w-3xl flex-col lg:h-[calc(100dvh-12.5rem)]">
      {/* Provedor de IA plugável */}
      <AiSettingsCard />

      {/* Header do copiloto */}
      <div className="mb-3 mt-3 flex flex-wrap items-center gap-2">
        <Badge
          variant="outline"
          className="border-emerald-500/40 bg-emerald-500/10 text-[11px] text-emerald-600 dark:text-emerald-400"
        >
          <ShieldCheck className="size-3" aria-hidden />
          Text-to-SQL governado · apenas SELECT
        </Badge>
        <p className="text-[11px] text-muted-foreground">
          O SQL é gerado por IA, validado por guard-rails e executado com LIMIT.
        </p>
      </div>

      {/* Mensagens */}
      <div
        ref={scrollRef}
        className="scrollbar-thin flex-1 space-y-4 overflow-y-auto rounded-xl border bg-card p-4"
        role="log"
        aria-label="Conversa com o copiloto de dados"
      >
        {messages.length === 0 && !loading ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 py-8 text-center">
            <span className="flex size-12 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500 dark:text-emerald-400">
              <BrainCircuit className="size-6" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-medium text-zinc-200">
                Pergunte em português sobre os dados do warehouse
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
                Eu gero o SQL, executo com guard-rails (somente SELECT, LIMIT automático) e
                analiso o resultado. Ex.: “Qual categoria teve a maior margem em novembro?”
              </p>
            </div>
          </div>
        ) : null}

        {messages.map((m) =>
          m.role === "user" ? (
            <UserBubble key={m.id} text={m.text ?? ""} />
          ) : (
            <AssistantBubble key={m.id} msg={m} />
          )
        )}

        {loading ? (
          <div className="flex items-start gap-2.5">
            <span
              className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500 dark:text-emerald-400"
              aria-hidden
            >
              <Sparkles className="size-3.5" />
            </span>
            <div className="flex items-center gap-3 rounded-xl rounded-tl-sm border border-zinc-800 bg-zinc-900 px-3.5 py-3">
              <ThinkingIndicator />
              <span className="text-xs text-muted-foreground">
                Gerando SQL, executando e analisando…
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {/* Sugestões + input */}
      <div className="mt-3">
        <div className="no-scrollbar mb-2.5 flex gap-2 overflow-x-auto pb-0.5">
          {SUGESTOES.map((s) => (
            <button
              key={s}
              type="button"
              disabled={loading}
              onClick={() => enviar(s)}
              className="shrink-0 rounded-full border border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-emerald-500 disabled:opacity-50 dark:hover:text-emerald-400"
            >
              {s}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2 rounded-xl border bg-card p-2 focus-within:border-emerald-500/50">
          <Textarea
            value={pergunta}
            onChange={(e) => setPergunta(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                enviar();
              }
            }}
            rows={1}
            disabled={loading}
            aria-label="Pergunta para o copiloto"
            placeholder="Ex.: qual o ticket médio por segmento de cliente?"
            className="max-h-28 min-h-9 flex-1 resize-none border-0 bg-transparent p-1.5 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <Button
            size="sm"
            className="h-9 w-9 shrink-0 bg-emerald-700 p-0 text-white hover:bg-emerald-800"
            onClick={() => enviar()}
            disabled={loading || !pergunta.trim()}
            aria-label="Enviar pergunta"
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Send className="size-4" aria-hidden />
            )}
          </Button>
        </div>
        <p className="mt-1.5 px-1 text-[10.5px] text-muted-foreground">
          Enter envia · Shift+Enter quebra linha · a resposta pode levar até 25 s (IA em duas
          etapas: geração do SQL + análise do resultado)
        </p>
      </div>
    </div>
  );
}
