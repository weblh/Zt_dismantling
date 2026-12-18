import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tooltip,
  message,
} from 'antd';
import {
  DeleteOutlined,
  ReloadOutlined,
  UndoOutlined,
  ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import {
  getBizRecycleBizKeys,
  listBizRecycle,
  purgeBizRecycle,
  restoreBizRecycle,
  type BizRecycleItem,
} from '@/api/bizRecycle';
import PageHeaderBar from '@/components/PageHeaderBar';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { withMobilePagination } from '@/utils/mobileUi';

const PAGE_LIST_KEY = 'system.recycle-bin';

export default function SystemRecycleBinPage() {
  const isMobile = useIsMobile();
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<BizRecycleItem[]>([]);
  const [bizKeys, setBizKeys] = useState<Record<string, string>>({});
  const [bizKey, setBizKey] = useState<string | undefined>();
  const [keyword, setKeyword] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listBizRecycle({
        bizKey: bizKey || undefined,
        keyword: keyword.trim() || undefined,
        limit: 300,
      });
      setRows(res.data || []);
    } catch {
      // interceptor
    } finally {
      setLoading(false);
    }
  }, [bizKey, keyword]);

  useEffect(() => {
    getBizRecycleBizKeys()
      .then((res) => setBizKeys(res.data || {}))
      .catch(() => {});
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const bizOptions = useMemo(
    () => [
      { value: '', label: '全部环节' },
      ...Object.entries(bizKeys).map(([value, label]) => ({ value, label })),
    ],
    [bizKeys],
  );

  const handleRestore = () => {
    if (!selectedRowKeys.length) {
      message.warning('请先勾选要恢复的数据');
      return;
    }
    Modal.confirm({
      title: '确认恢复',
      content: `将恢复选中的 ${selectedRowKeys.length} 条数据到原业务列表。`,
      okText: '恢复',
      onOk: async () => {
        const res = await restoreBizRecycle(selectedRowKeys.map(Number));
        message.success(`已恢复 ${res.data?.count ?? selectedRowKeys.length} 条`);
        setSelectedRowKeys([]);
        await load();
      },
    });
  };

  const handlePurge = () => {
    if (!selectedRowKeys.length) {
      message.warning('请先勾选要彻底删除的数据');
      return;
    }
    Modal.confirm({
      title: '彻底删除',
      content: `将彻底删除选中的 ${selectedRowKeys.length} 条，不可再恢复（镜像数据也会继续屏蔽）。`,
      okText: '彻底删除',
      okType: 'danger',
      onOk: async () => {
        const res = await purgeBizRecycle(selectedRowKeys.map(Number));
        message.success(`已彻底删除 ${res.data?.count ?? selectedRowKeys.length} 条`);
        setSelectedRowKeys([]);
        await load();
      },
    });
  };

  const baseColumns: ColumnsType<BizRecycleItem> = [
    { title: '环节', dataIndex: 'bizLabel', width: 140, ellipsis: true },
    { title: '编号', dataIndex: 'entryCode', width: 120, ellipsis: true },
    { title: '摘要', dataIndex: 'title', ellipsis: true },
    { title: '记录ID', dataIndex: 'recordId', width: 120, ellipsis: true },
    { title: '删除人', dataIndex: 'deletedByName', width: 100 },
    { title: '删除时间', dataIndex: 'deletedAt', width: 170 },
  ];

  const { columns, resetColumnSettings } = useListTableConfig<BizRecycleItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns: baseColumns,
    enableHeaderMenu: false,
  });

  return (
    <div className="page-container">
      <PageHeaderBar
        title="回收站"
        extra={
          <Space wrap>
            <Tooltip title="恢复默认列宽与列顺序">
              <Button
                icon={<ColumnWidthOutlined />}
                onClick={() => {
                  resetColumnSettings();
                  message.success('已重置列设置');
                }}
              >
                重置列设置
              </Button>
            </Tooltip>
            <Button icon={<ReloadOutlined />} onClick={() => void load()}>
              刷新
            </Button>
          </Space>
        }
      />
      <Card styles={{ body: { padding: 0 } }}>
        <div
          style={{
            padding: '8px 16px',
            background: '#fffbe6',
            color: '#ad6800',
            borderBottom: '1px solid #ffe58f',
          }}
        >
          各业务环节「删除」会先进入回收站，可在此恢复或彻底删除。彻底删除后列表仍屏蔽简道云镜像回显。
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '8px 16px',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
          <Space wrap>
            <Button
              type="primary"
              icon={<UndoOutlined />}
              disabled={!selectedRowKeys.length}
              onClick={handleRestore}
            >
              恢复
            </Button>
            <Button
              danger
              icon={<DeleteOutlined />}
              disabled={!selectedRowKeys.length}
              onClick={handlePurge}
            >
              彻底删除
            </Button>
          </Space>
          <Space wrap>
            <Select
              allowClear
              placeholder="全部环节"
              style={{ minWidth: 180 }}
              options={bizOptions}
              value={bizKey || ''}
              onChange={(v) => setBizKey(v || undefined)}
            />
            <Input.Search
              allowClear
              placeholder="编号/摘要/删除人"
              style={{ width: isMobile ? '100%' : 220 }}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onSearch={() => void load()}
            />
          </Space>
        </div>
        <Table<BizRecycleItem>
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={rows}
          rowSelection={{
            selectedRowKeys,
            onChange: setSelectedRowKeys,
          }}
          pagination={withMobilePagination(isMobile, { pageSize: 20 })}
          scroll={{ x: 960 }}
          size="middle"
        />
      </Card>
    </div>
  );
}
