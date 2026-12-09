import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Pagination,
  Spin,
  message,
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { syncJdySettlement } from '@/api/jdy';

import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import H5Fab from '@app/components/H5Fab';
import { fmtNum, statusTag, useH5BizList } from '@app/hooks/useH5BizList';
import { buildH5BizMoreItems, h5ExportRows } from '@app/utils/h5BizOps';
import { h5OpenForm } from '@app/utils/h5Nav';

const BIZ_KEY = 'settlement';

type Item = {
  id: number;
  dataId?: string;
  settlementStatus: string;
  code: string;
  returnDate: string;
  weighDate: string;
  plateNumber: string;
  vehicleType: string;
  vehicleModel?: string;
  supplier: string;
  salesperson: string;
  returnLocation?: string;
  tonnage: number;
  unitPrice: number;
  totalPrice: number;
  remark?: string;
  submitter?: string;
  updateTime: string;
  submitTime: string;
};

function mapRow(r: Record<string, unknown>): Item {
  return {
    id: Number(r.id) || 0,
    dataId: r.dataId ? String(r.dataId) : undefined,
    settlementStatus: String(r.settlementStatus || ''),
    code: String(r.code || ''),
    returnDate: String(r.returnDate || ''),
    weighDate: String(r.weighDate || ''),
    plateNumber: String(r.plateNumber || ''),
    vehicleType: String(r.vehicleType || ''),
    vehicleModel: String(r.vehicleModel || ''),
    supplier: String(r.supplier || ''),
    salesperson: String(r.salesperson || ''),
    returnLocation: String(r.returnLocation || ''),
    tonnage: Number(r.tonnage) || 0,
    unitPrice: Number(r.unitPrice) || 0,
    totalPrice: Number(r.totalPrice) || 0,
    remark: String(r.remark || ''),
    submitter: String(r.submitter || ''),
    updateTime: String(r.updateTime || ''),
    submitTime: String(r.submitTime || ''),
  };
}


export default function H5SettlementPage() {
  const navigate = useNavigate();
  const list = useH5BizList<Item>({
    bizKey: BIZ_KEY,
    mapRow,
    syncFn: syncJdySettlement,
  });

  return (
    <div className="h5-page h5-page--with-fab">
      <div className="h5-tip">业务结账与电脑端共用同一数据。手机可查、可建单；「同步」仅拉取简道云；扣款项等明细请用电脑端。</div>
      <H5ListToolbar
        placeholder="搜索车牌 / 编号 / 供应商"
        searchValue={list.searchValue}
        onSearchValueChange={list.setSearchValue}
        onSearch={list.handleSearch}
        onFilterClick={() => message.info('请用搜索框按关键字筛选')}
        moreItems={buildH5BizMoreItems({
          syncing: list.syncing,
          onSync: list.handleSync,
          onExport: () =>
            h5ExportRows(
              list.dataSource as unknown as Record<string, unknown>[],
              [
                { key: 'code', title: '编号' },
                { key: 'plateNumber', title: '车牌' },
                { key: 'supplier', title: '供应商' },
                { key: 'settlementStatus', title: '结账状态' },
                { key: 'submitTime', title: '提交时间' },
              ],
              '业务结账',
            ),
        })}
        onRefresh={list.reload}
        refreshLoading={list.loading}
      />

      {list.loading ? (
        <div className="h5-empty">
          <Spin tip="加载中..." />
        </div>
      ) : list.dataSource.length === 0 ? (
        <div className="h5-empty">暂无结账数据</div>
      ) : (
        <div className="h5-list">
          {list.dataSource.map((item) => {
            const settled =
              item.settlementStatus === 'settled' || item.settlementStatus === '已结账';
            return (
              <H5ListCard
                key={item.dataId || item.id}
                title={`${item.plateNumber || '无车牌'} · ${item.code || '—'}`}
                tags={settled ? statusTag('已结账', 'success') : statusTag('未结账', 'warning')}
                fields={[
                  { label: '供应商', value: item.supplier || '—' },
                  { label: '业务员', value: item.salesperson || '—' },
                  { label: '过磅日期', value: item.weighDate || '—' },
                  { label: '回车日期', value: item.returnDate || '—' },
                  { label: '吨位', value: fmtNum(item.tonnage) },
                  { label: '总价', value: item.totalPrice != null && Number.isFinite(Number(item.totalPrice)) ? String(Number(item.totalPrice)) : '—' },
                ]}
                footer={
                  <>
                    <span className="h5-list-card__label" style={{ margin: 0 }}>
                      {item.updateTime || item.submitTime || ''}
                    </span>
                    <Button
                      type="primary"
                      ghost
                      size="middle"
                      className="h5-card-action"
                      onClick={() => h5OpenForm(navigate, '/business/settlement', { id: item.id, title: '编辑结账' })}
                    >
                      编辑
                    </Button>
                  </>
                }
              />
            );
          })}
        </div>
      )}

      {list.total > 0 ? (
        <div className="h5-pagination">
          <Pagination
            simple
            current={list.pageNo}
            pageSize={list.pageSize}
            total={list.total}
            onChange={(p, s) => {
              list.setPageNo(p);
              list.setPageSize(s);
            }}
          />
        </div>
      ) : null}

      <H5Fab icon={<PlusOutlined />} label="添加结账" onClick={() => h5OpenForm(navigate, '/business/settlement', { title: '添加结账' })} />

    </div>
  );
}
