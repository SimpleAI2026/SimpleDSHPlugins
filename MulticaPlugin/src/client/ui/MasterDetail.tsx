import type { CSSProperties, ReactNode } from 'react';
import { Button } from './Button.tsx';
import { UiIcon } from './Icons.tsx';
import { useMulticaLocale } from '../app/locale.ts';

export interface MasterDetailProps {
  list: ReactNode;
  detail: ReactNode;
  detailOpen: boolean;
  detailEmpty?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  listWidth?: number;
  className?: string;
}

export function MasterDetail({ list, detail, detailOpen, detailEmpty, onBack, backLabel, listWidth, className = '' }: MasterDetailProps) {
  const locale = useMulticaLocale();
  const style = listWidth ? ({ '--multica-md-list-w': `${listWidth}px` } as CSSProperties) : undefined;
  return <div className={`multica-master-detail${className ? ` ${className}` : ''}`} data-detail-open={detailOpen} style={style}>
    <div className="multica-master-detail-list">{list}</div>
    <div className="multica-master-detail-detail">
      {detailOpen ? <>
        {onBack ? <div className="multica-master-detail-back"><Button variant="quiet" size="sm" onClick={onBack}><UiIcon name="back" size={14} />{backLabel ?? locale.t('common.back')}</Button></div> : null}
        {detail}
      </> : detailEmpty ?? detail}
    </div>
  </div>;
}

export interface SelectableListProps<T extends { id: string }> {
  items: T[];
  selectedId: string | null;
  onSelect?: (id: string) => void;
  renderItem: (item: T, selected: boolean) => ReactNode;
  itemKey?: (item: T) => string;
  ariaLabel?: string;
  className?: string;
}

export function SelectableList<T extends { id: string }>({ items, selectedId, onSelect, renderItem, itemKey, ariaLabel, className = '' }: SelectableListProps<T>) {
  return <ul className={`multica-selectable-list${className ? ` ${className}` : ''}`} aria-label={ariaLabel}>
    {items.map((item) => {
      const selected = item.id === selectedId;
      return <li key={itemKey ? itemKey(item) : item.id} className="multica-selectable-item" data-selected={selected ? 'true' : undefined} onClick={() => onSelect?.(item.id)}>{renderItem(item, selected)}</li>;
    })}
  </ul>;
}
