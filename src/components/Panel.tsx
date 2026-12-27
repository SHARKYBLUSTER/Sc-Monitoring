import { useId, type ReactNode } from "react";

interface PanelProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  hideHeader?: boolean;
}

export function Panel({ title, subtitle, action, children, className = "", hideHeader = false }: PanelProps) {
  const titleId = useId();
  return (
    <section
      className={`panel ${className}`}
      aria-labelledby={hideHeader ? undefined : titleId}
      aria-label={hideHeader ? title : undefined}
    >
      {hideHeader ? null : (
        <header className="panel-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          {action ? <div className="panel-action">{action}</div> : null}
        </header>
      )}
      <div className="panel-body">{children}</div>
    </section>
  );
}
