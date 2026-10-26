import type { ReactNode, ButtonHTMLAttributes } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: ReactNode;
  label?: string;
};

export default function H5Fab({ icon, label = '添加', className, ...rest }: Props) {
  return (
    <button type="button" className={`h5-fab${className ? ` ${className}` : ''}`} aria-label={label} {...rest}>
      {icon ?? '+'}
    </button>
  );
}
