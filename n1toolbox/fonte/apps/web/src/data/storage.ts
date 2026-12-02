/**
 * Camada de dados — implementação local (localStorage).
 * Ao migrar para Supabase, apenas este arquivo muda: as telas usam useCollection/useSetting.
 */
import { useCallback, useEffect, useState } from "react";
import { useBaseConhecimento } from "./base-conhecimento";

const PREFIX = "n1toolbox:";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T) {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* armazenamento indisponível: mantém em memória */
  }
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export interface Entity { id: string }

/** A Base de Conhecimento ("kb.articles") é guardada pelo motor: ver data/base-conhecimento.ts. */
export function useCollection<T extends Entity>(key: string, seed: () => T[]) {
  // a chave de cada tela é fixa, então a ordem dos hooks não muda entre renderizações
  if (key === "kb.articles") return useBaseConhecimento() as unknown as ReturnType<typeof useColecaoLocal<T>>;
  return useColecaoLocal(key, seed);
}

function useColecaoLocal<T extends Entity>(key: string, seed: () => T[]) {
  const [items, setItems] = useState<T[]>(() => read<T[] | null>(key, null) ?? seed());
  useEffect(() => write(key, items), [key, items]);

  const upsert = useCallback((item: T) => {
    setItems((prev) => (prev.some((p) => p.id === item.id) ? prev.map((p) => (p.id === item.id ? item : p)) : [item, ...prev]));
  }, []);
  const remove = useCallback((id: string) => setItems((prev) => prev.filter((p) => p.id !== id)), []);
  const reset = useCallback(() => setItems(seed()), [seed]);

  return { items, upsert, remove, reset };
}

export function useSetting<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => read(key, fallback));
  useEffect(() => write(key, value), [key, value]);
  return [value, setValue] as const;
}
