# Conectores Salesforce / Jira (Fase 7)

Implementados somente após autorização das APIs. Interface comum planejada:

```ts
interface Connector {
  provider: "salesforce" | "jira";
  status(): Promise<"not_configured" | "connected" | "error">;
  search(query: SearchQuery): Promise<SourceRecord[]>; // somente leitura
  get(id: string): Promise<SourceRecord | null>;
}
```
