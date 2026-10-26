import type { CSSProperties } from 'react';
import { ICP } from '@/config/icp';

type Props = {
  className?: string;
  style?: CSSProperties;
};

/** 页脚 ICP 备案链接（跳转工信部备案查询） */
export default function IcpBeianLink({ className, style }: Props) {
  return (
    <a
      className={className}
      style={style}
      href={ICP.queryUrl}
      target="_blank"
      rel="noreferrer"
    >
      {ICP.number}
    </a>
  );
}
