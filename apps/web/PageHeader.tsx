import type { ReactNode } from "react";

export function PageHeader({
  title,
  indicator,
  children,
}: {
  title: string;
  indicator: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="toolbar page-header">
      <div className="page-title">
        <h1>{title}</h1>
        {indicator}
      </div>
      {children}
    </div>
  );
}
