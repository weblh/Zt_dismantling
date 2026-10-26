import type { ReactNode } from 'react';
import { Button, Dropdown, Input, type MenuProps } from 'antd';
import { FilterOutlined, MoreOutlined, ReloadOutlined } from '@ant-design/icons';

type Props = {
  placeholder?: string;
  searchValue: string;
  onSearchValueChange: (v: string) => void;
  onSearch: (v?: string) => void;
  onFilterClick?: () => void;
  /** 重新查询列表 */
  onRefresh?: () => void;
  refreshLoading?: boolean;
  moreItems?: MenuProps['items'];
  extra?: ReactNode;
};

/** H5 列表顶栏：搜索占满 + 筛选 + 刷新 + 更多 */
export default function H5ListToolbar({
  placeholder = '搜索',
  searchValue,
  onSearchValueChange,
  onSearch,
  onFilterClick,
  onRefresh,
  refreshLoading,
  moreItems,
  extra,
}: Props) {
  return (
    <div className="h5-search-bar">
      <Input.Search
        placeholder={placeholder}
        value={searchValue}
        onChange={(e) => onSearchValueChange(e.target.value)}
        onSearch={onSearch}
        allowClear
        enterButton
      />
      {onFilterClick ? (
        <Button
          className="h5-toolbar-btn h5-toolbar-btn--filter"
          icon={<FilterOutlined />}
          onClick={onFilterClick}
          aria-label="筛选"
        />
      ) : null}
      {onRefresh ? (
        <Button
          className="h5-toolbar-btn"
          icon={<ReloadOutlined />}
          onClick={onRefresh}
          loading={refreshLoading}
          aria-label="刷新"
        />
      ) : null}
      {moreItems && moreItems.length > 0 ? (
        <Dropdown menu={{ items: moreItems }} placement="bottomRight" trigger={['click']}>
          <Button className="h5-toolbar-btn" icon={<MoreOutlined />} aria-label="更多" />
        </Dropdown>
      ) : null}
      {extra}
    </div>
  );
}
