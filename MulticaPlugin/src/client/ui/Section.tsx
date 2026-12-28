import type { ReactNode } from 'react';

export interface SectionProps {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Section({ title, description, actions, children, className = '' }: SectionProps) {
  return <section className={`multica-section${className ? ` ${className}` : ''}`}>
    {title !== undefined || description !== undefined || actions ? <div className="multica-section-header">
      <div>{title !== undefined ? <h2 className="multica-section-title">{title}</h2> : null}{description !== undefined ? <p className="multica-section-description">{description}</p> : null}</div>
      {actions ? <div className="multica-section-actions">{actions}</div> : null}
    </div> : null}
    <div className="multica-section-body">{children}</div>
  </section>;
}

export interface PropertyGridProps {
  items: Array<{ label: ReactNode; value: ReactNode }>;
  className?: string;
}

export function PropertyGrid({ items, className = '' }: PropertyGridProps) {
  return <dl className={`multica-property-grid${className ? ` ${className}` : ''}`}>
    {items.map((item, index) => <div key={index}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
  </dl>;
}
