"use client";

// Provedor de IA plugável — status ativo + formulário para conectar qualquer
// LLM (OpenAI, GLM, Claude, Gemini, DeepSeek, Groq, OpenRouter, Ollama…).
// A API key é enviada apenas ao backend e nunca volta ao cliente (só máscara).

import * as React from "react";
import {
  CheckCircle2,
  ChevronDown,
  Cpu,
  KeyRound,
  Loader2,
  PlugZap,
  RotateCcw,
  XCircle,
} from "lucide-react";

import { useToast } from "@/hooks/use-toast";
import {
  DataApi,
  msFmt,
  type AiConfigData,
  type AiSource,
} from "@/lib/client/dataplatform";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const FONTE_BADGE: Record<AiSource, { label: string; className: string }> = {
  fallback: {
    label: "IA incluída do ambiente",
    className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  env: {
    label: "via variáveis de ambiente",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  banco: {
    label: "configurado por você",
    className: "border-teal-500/40 bg-teal-500/10 text-teal-600 dark:text-teal-400",
  },
};

export default function AiSettingsCard() {
  const { toast } = useToast();
  const [config, setConfig] = React.useState<AiConfigData | null>(null);
  const [open, setOpen] = React.useState(false);
  const [preset, setPreset] = React.useState<string>("");
  const [apiKey, setApiKey] = React.useState("");
  const [baseUrl, setBaseUrl] = React.useState("");
  const [model, setModel] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);

  const load = React.useCallback(() => {
    let cancelled = false;
    DataApi.aiConfig()
      .then((d) => {
        if (!cancelled) setConfig(d);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => load(), [load]);

  const presets = config?.presets ?? [];
  const presetAtivo = preset || config?.status.preset || "sandbox";
  const sel = presets.find((p) => p.id === presetAtivo);
  const ehSandbox = sel?.kind === "zai";

  const abrir = () => {
    if (!open) {
      setPreset(config?.status.preset ?? "sandbox");
      setBaseUrl(config?.status.baseUrl ?? "");
      setModel(config?.status.model ?? "");
      setApiKey("");
    }
    setOpen((o) => !o);
  };

  const trocarPreset = (id: string) => {
    setPreset(id);
    const p = presets.find((x) => x.id === id);
    setBaseUrl(p?.baseUrl ?? "");
    setModel(p?.model ?? "");
    setApiKey("");
  };

  const salvar = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const d = await DataApi.aiSave({
        preset: presetAtivo,
        ...(ehSandbox ? {} : { apiKey: apiKey.trim() || undefined }),
        ...(ehSandbox ? {} : { baseUrl: baseUrl.trim() || undefined }),
        ...(ehSandbox ? {} : { model: model.trim() || undefined }),
      });
      setConfig(d);
      setApiKey("");
      setOpen(false);
      toast({
        title: "Provedor de IA atualizado",
        description: `O copiloto agora usa ${d.status.label}${d.status.model ? ` · ${d.status.model}` : ""}.`,
      });
    } catch (e) {
      toast({
        title: "Não foi possível salvar",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const testar = async () => {
    if (testing) return;
    // Dry-run: valida a configuração do formulário SEM persistir nada —
    // só salva depois que a conexão passar (provedores ativos continuam intactos).
    setTesting(true);
    try {
      const r = await DataApi.aiTest({
        preset: presetAtivo,
        ...(ehSandbox ? {} : { apiKey: apiKey.trim() || undefined }),
        ...(ehSandbox ? {} : { baseUrl: baseUrl.trim() || undefined }),
        ...(ehSandbox ? {} : { model: model.trim() || undefined }),
      });
      const d = await DataApi.aiSave({
        preset: presetAtivo,
        ...(ehSandbox ? {} : { apiKey: apiKey.trim() || undefined }),
        ...(ehSandbox ? {} : { baseUrl: baseUrl.trim() || undefined }),
        ...(ehSandbox ? {} : { model: model.trim() || undefined }),
      });
      setConfig(d);
      setApiKey("");
      setOpen(false);
      toast({
        title: `Conectado: ${r.label}`,
        description: `Resposta em ${msFmt(r.ms)} — “${r.resposta.slice(0, 60)}”`,
      });
    } catch (e) {
      toast({
        title: "Falha na conexão",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setTesting(false);
    }
  };

  const restaurar = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const d = await DataApi.aiReset();
      setConfig(d);
      setPreset("sandbox");
      setApiKey("");
      setOpen(false);
      toast({ title: "Voltou para a IA incluída do ambiente." });
    } catch (e) {
      toast({
        title: "Não foi possível restaurar",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const badge = FONTE_BADGE[config?.status.source ?? "fallback"];

  return (
    <div className="rounded-xl border bg-card">
      {/* Linha de status (sempre visível) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className="flex size-6 shrink-0 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            aria-hidden
          >
            <Cpu className="size-3.5" />
          </span>
          <span className="text-xs font-medium text-zinc-200">Provedor de IA</span>
          {config ? (
            <>
              <Badge variant="outline" className={cn("text-[10px]", badge.className)}>
                {badge.label}
              </Badge>
              <span className="truncate font-mono text-[11px] text-zinc-400">
                {config.status.label}
                {config.status.model ? ` · ${config.status.model}` : ""}
              </span>
            </>
          ) : (
            <span className="text-[11px] text-zinc-500">carregando…</span>
          )}
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1.5 px-2 text-[11px] text-zinc-400 hover:text-zinc-200"
          onClick={abrir}
          aria-expanded={open}
          aria-label={open ? "Fechar configuração de IA" : "Trocar IA (configurar provedor)"}
        >
          <PlugZap className="size-3.5" aria-hidden />
          {open ? "Fechar" : "Trocar IA"}
          <ChevronDown
            className={cn("size-3.5 transition-transform", open && "rotate-180")}
            aria-hidden
          />
        </Button>
      </div>

      {/* Formulário (colapsado por padrão) */}
      {open && sel ? (
        <div className="space-y-3.5 border-t px-3.5 py-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="ai-preset" className="text-[11px] text-zinc-400">
              Provedor
            </Label>
            <Select value={presetAtivo} onValueChange={trocarPreset}>
              <SelectTrigger id="ai-preset" className="h-9 text-xs">
                <SelectValue placeholder="Escolha o provedor" />
              </SelectTrigger>
              <SelectContent>
                {presets.map((p) => (
                  <SelectItem key={p.id} value={p.id} className="text-xs">
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!ehSandbox ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="ai-key" className="text-[11px] text-zinc-400">
                  API key{" "}
                  {sel.keyOptional ? (
                    <span className="text-zinc-500">(opcional para provedores locais)</span>
                  ) : null}
                </Label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-500"
                    aria-hidden
                  />
                  <Input
                    id="ai-key"
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      config?.status.apiKeyMascarada
                        ? `deixe vazio para manter ${config.status.apiKeyMascarada}`
                        : "cole a API key do provedor"
                    }
                    className="h-9 pl-8 font-mono text-xs"
                    autoComplete="off"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ai-url" className="text-[11px] text-zinc-400">
                    Base URL
                  </Label>
                  <Input
                    id="ai-url"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder={sel.baseUrl ?? "https://…"}
                    className="h-9 font-mono text-xs"
                    spellCheck={false}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ai-model" className="text-[11px] text-zinc-400">
                    Modelo
                  </Label>
                  <Input
                    id="ai-model"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder={sel.model ?? "ex.: gpt-4o-mini"}
                    className="h-9 font-mono text-xs"
                    spellCheck={false}
                  />
                </div>
              </div>
            </>
          ) : null}

          {sel.hint ? (
            <p className="text-[11px] leading-relaxed text-zinc-500">{sel.hint}</p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              className="h-8 gap-1.5 bg-emerald-700 text-white hover:bg-emerald-800"
              onClick={() => void salvar()}
              disabled={saving || testing}
            >
              {saving ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <CheckCircle2 className="size-3.5" aria-hidden />
              )}
              {ehSandbox ? "Usar IA incluída" : "Salvar e usar"}
            </Button>
            {!ehSandbox ? (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                onClick={() => void testar()}
                disabled={saving || testing}
              >
                {testing ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <PlugZap className="size-3.5" aria-hidden />
                )}
                Testar conexão
              </Button>
            ) : null}
            {config?.status.source !== "fallback" ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 gap-1.5 text-zinc-400 hover:text-zinc-200"
                onClick={() => void restaurar()}
                disabled={saving || testing}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Restaurar IA incluída
              </Button>
            ) : null}
            <p className="ml-auto flex items-center gap-1 text-[10px] text-muted-foreground">
              <XCircle className="size-3" aria-hidden />
              a chave fica só no servidor — o navegador nunca a recebe
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
