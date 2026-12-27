import { contextLabels } from "../services/format";
import type { Context } from "../types";

interface PageHeaderProps {
  title: string;
  description: string;
  context: Context;
  rawContext: Context;
}

export function PageHeader({ title, description, context, rawContext }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div>
        <p className="eyebrow">SC // MONITORING</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="context-block" aria-label="Contexte de jeu">
        <span>Contexte stabilisé · 250 ms</span>
        <strong>{contextLabels[context]}</strong>
        {rawContext !== context ? <small>Brut : {contextLabels[rawContext]}</small> : null}
      </div>
    </header>
  );
}
