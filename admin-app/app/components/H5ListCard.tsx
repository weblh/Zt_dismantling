import type { ReactNode } from 'react';

export type H5ListCardField = {
  label: string;
  value?: ReactNode;
};

type Props = {
  title: ReactNode;
  tags?: ReactNode;
  fields?: H5ListCardField[];
  footer?: ReactNode;
  onClick?: () => void;
};

export default function H5ListCard({ title, tags, fields, footer, onClick }: Props) {
  return (
    <div
      className="h5-list-card"
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      style={onClick ? { cursor: 'pointer' } : undefined}
    >
      <div className="h5-list-card__head">
        <div className="h5-list-card__title">{title}</div>
        {tags ? <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>{tags}</div> : null}
      </div>
      {fields && fields.length > 0 ? (
        <div className="h5-list-card__meta">
          {fields.map((f) => (
            <div key={f.label} className="h5-list-card__field">
              <span className="h5-list-card__label">{f.label}</span>
              <div className="h5-list-card__value">{f.value ?? '—'}</div>
            </div>
          ))}
        </div>
      ) : null}
      {footer ? <div className="h5-list-card__footer">{footer}</div> : null}
    </div>
  );
}
