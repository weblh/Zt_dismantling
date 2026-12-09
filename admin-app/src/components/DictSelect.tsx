import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Select } from 'antd';
import type { SelectProps } from 'antd';
import { useIsMobile } from '@/hooks/useIsMobile';
import { getDictOptions, type DictKey } from '@/utils/dictStore';
import { BIZ_KEY_TO_DICT_TYPE, hydrateBizFromDictServer } from '@/utils/dictHydrate';
import MobileSearchSelect from '@/components/MobileSearchSelect';

const DICT_TO_BIZ: Record<DictKey, string> = {
  supplier: 'supplier',
  payee: 'payee-info',
  salesman: 'salesman',
  vehicleModel: 'vehicle-model',
  warehouse: 'warehouse',
  productName: 'product-name',
  staff: 'staff',
};

interface DictSelectProps extends Omit<SelectProps, 'options'> {
  dict: DictKey;
  /** 打开下拉时刷新字典（基础资料新增后立即可见） */
  refreshToken?: number | string | boolean;
}

/** 基础资料 / 简道云字典作为下拉选项；H5/移动端使用底部上滑搜索选择 */
export default function DictSelect({ dict, refreshToken, ...rest }: DictSelectProps) {
  const isMobile = useIsMobile();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bizKey = DICT_TO_BIZ[dict];
    if (!bizKey || !BIZ_KEY_TO_DICT_TYPE[bizKey]) return;
    hydrateBizFromDictServer(bizKey).then((ok) => {
      if (ok) setTick((t) => t + 1);
    });
  }, [dict, refreshToken]);

  const options = useMemo(() => getDictOptions(dict), [dict, refreshToken, tick]);

  const refreshOnOpen = (open: boolean) => {
    if (!open) return;
    const bizKey = DICT_TO_BIZ[dict];
    if (bizKey) {
      hydrateBizFromDictServer(bizKey).finally(() => setTick((t) => t + 1));
    } else {
      setTick((t) => t + 1);
    }
  };

  if (isMobile && rest.mode !== 'multiple' && rest.mode !== 'tags') {
    const {
      value,
      onChange,
      placeholder,
      allowClear,
      disabled,
      showSearch,
      loading,
      className,
      style,
      notFoundContent,
    } = rest;

    return (
      <MobileSearchSelect
        value={value as string | number | null | undefined}
        onChange={(v) => {
          // 兼容 antd Select onChange(value, option)
          (onChange as ((val: unknown) => void) | undefined)?.(v);
        }}
        options={options}
        placeholder={typeof placeholder === 'string' ? placeholder : '请选择'}
        allowClear={allowClear !== false}
        disabled={disabled}
        showSearch={showSearch !== false}
        loading={!!loading}
        className={className}
        style={style}
        notFoundContent={notFoundContent as ReactNode}
        onOpenChange={refreshOnOpen}
      />
    );
  }

  return (
    <Select
      showSearch
      allowClear
      optionFilterProp="label"
      placeholder="请选择"
      options={options}
      onOpenChange={refreshOnOpen}
      {...rest}
    />
  );
}
