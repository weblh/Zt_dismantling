import type { CSSProperties } from 'react';
import { ICP, MPS } from '@/config/icp';

type Props = {
  className?: string;
  style?: CSSProperties;
};

/** 页脚备案：工信部 ICP + 公安联网备案（图标在编号左侧） */
export default function IcpBeianLink({ className, style }: Props) {
  return (
    <span className={className ? `${className} beian-links` : 'beian-links'} style={style}>
      <a
        className="beian-links__mps"
        href={MPS.queryUrl}
        target="_blank"
        rel="noreferrer"
      >
        <img src={MPS.iconUrl} alt="" width={16} height={16} />
        {MPS.number}
      </a>
      <a href={ICP.queryUrl} target="_blank" rel="noreferrer">
        {ICP.number}
      </a>
    </span>
  );
}
