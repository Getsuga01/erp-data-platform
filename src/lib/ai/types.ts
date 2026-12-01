// Camada de IA plugável — tipos do contrato entre o app e os provedores de LLM.

export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface CompleteOptions {
  temperature?: number;
  maxTokens?: number;
}

// Adaptadores suportados. openai_compatible cobre qualquer API no formato
// /chat/completions da OpenAI (OpenAI, GLM/Z.ai, DeepSeek, Groq, OpenRouter,
// Ollama, LM Studio, vLLM...) — bastando baseUrl, modelo e chave.
export type ProviderKind = 'openai_compatible' | 'anthropic' | 'gemini' | 'zai';

export interface LlmProvider {
  /** Rótulo amigável para logs, UI e mensagens de erro (ex.: "OpenAI · gpt-4o-mini"). */
  label: string;
  /** Tipo do adaptador. */
  kind: ProviderKind;
  /** Envia as mensagens e devolve apenas o texto final do modelo. */
  complete(messages: ChatMessage[], opts?: CompleteOptions): Promise<string>;
}
