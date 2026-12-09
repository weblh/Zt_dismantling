import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode, ThHTMLAttributes } from 'react';
import { HolderOutlined } from '@ant-design/icons';

export interface ResizableTitleProps extends ThHTMLAttributes<HTMLTableCellElement> {
  width?: number;
  /** 列唯一 key，用于拖拽改序 */
  columnKey?: string;
  onResize?: (width: number) => void;
  onResizeStop?: (width: number) => void;
  /** 是否允许拖拽改序（固定列一般为 false） */
  reorderable?: boolean;
  onColumnDragStart?: (columnKey: string) => void;
  onColumnDrop?: (targetKey: string) => void;
  children?: ReactNode;
}

const handleStyle: CSSProperties = {
  position: 'absolute',
  right: 0,
  top: 0,
  bottom: 0,
  width: 8,
  cursor: 'col-resize',
  zIndex: 2,
  userSelect: 'none',
};

const gripStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  marginRight: 4,
  color: '#bfbfbf',
  cursor: 'grab',
  touchAction: 'none',
  verticalAlign: 'middle',
};

/**
 * antd Table 表头：右侧拖拽改宽；可选左侧把手拖拽改列序（默认关闭）。
 * 注意：不能内联写 position:relative，否则会盖掉固定列的 position:sticky，
 * 导致表头与内容错位、出现空白（编号等固定列标题看起来「跑到后面」）。
 */
export default function ResizableTitle({
  onResize,
  onResizeStop,
  width,
  columnKey,
  reorderable = false,
  onColumnDragStart,
  onColumnDrop,
  children,
  style,
  className,
  ...restProps
}: ResizableTitleProps) {
  if (!width) {
    return (
      <th {...restProps} className={className} style={style}>
        {children}
      </th>
    );
  }

  const startResize = (e: ReactMouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = width;

    const onMove = (ev: MouseEvent) => {
      const next = Math.max(48, startWidth + (ev.clientX - startX));
      onResize?.(next);
    };

    const onUp = (ev: MouseEvent) => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      const next = Math.max(48, startWidth + (ev.clientX - startX));
      onResizeStop?.(next);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const mergedClassName = ['list-resizable-th', className].filter(Boolean).join(' ');

  return (
    <th
      {...restProps}
      className={mergedClassName}
      style={style}
      onDragOver={(e) => {
        if (!reorderable || !columnKey) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      }}
      onDrop={(e) => {
        if (!reorderable || !columnKey) return;
        e.preventDefault();
        const from = e.dataTransfer.getData('text/plain');
        if (from) onColumnDragStart?.(from);
        onColumnDrop?.(columnKey);
      }}
    >
      {reorderable && columnKey ? (
        <span
          style={gripStyle}
          title="拖动调整列顺序"
          draggable
          onDragStart={(e) => {
            e.stopPropagation();
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', columnKey);
            onColumnDragStart?.(columnKey);
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <HolderOutlined />
        </span>
      ) : null}
      {children}
      <span
        style={handleStyle}
        title="拖动调整列宽"
        onMouseDown={startResize}
        onClick={(e) => e.stopPropagation()}
        onDragStart={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        draggable={false}
      />
    </th>
  );
}
