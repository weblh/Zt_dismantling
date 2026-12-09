import { useEffect, useMemo, useState } from 'react';
import { Button, Input, Modal, Space, Table, Tooltip, message } from 'antd';
import { EyeOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import PageHeaderBar from '@/components/PageHeaderBar';
import {
  listOpenJsonInbox,
  type OpenJsonInboxItem,
  type OpenJsonType,
} from '@/api/openJsonInbox';
import { useIsMobile } from '@/hooks/useIsMobile';

type Props = {
  type: OpenJsonType;
  title: string;
};

function previewBody(body?: string) {
  if (!body) return '-';
  const text = body.replace(/\s+/g, ' ').trim();
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

function formatBody(body?: string) {
  if (!body) return '';
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

export default function JsonInboxPage({ type, title }: Props) {
  const isMobile = useIsMobile();
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<OpenJsonInboxItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [keyword, setKeyword] = useState('');
  const [detail, setDetail] = useState<OpenJsonInboxItem | null>(null);

  const load = async (page = pageNo, size = pageSize) => {
    setLoading(true);
    try {
      const res = await listOpenJsonInbox(type, {
        pageNo: page,
        pageSize: size,
        keyword: keyword.trim() || undefined,
      });
      setRows(res.data?.records || []);
      setTotal(res.data?.total || 0);
      setPageNo(page);
      setPageSize(size);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(1, pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  const columns: ColumnsType<OpenJsonInboxItem> = useMemo(
    () => [
      {
        title: 'ID',
        dataIndex: 'id',
        width: 90,
      },
      {
        title: '接收时间',
        dataIndex: 'createdAt',
        width: 180,
        render: (v) => v || '-',
      },
      {
        title: 'Content-Type',
        dataIndex: 'contentType',
        width: 160,
        ellipsis: true,
        render: (v) => v || '-',
      },
      {
        title: '来源 IP',
        dataIndex: 'clientIp',
        width: 140,
        render: (v) => v || '-',
      },
      {
        title: '报文预览',
        dataIndex: 'body',
        ellipsis: true,
        render: (v?: string) => previewBody(v),
      },
      {
        title: '操作',
        key: 'action',
        width: 100,
        fixed: isMobile ? undefined : 'right',
        render: (_, row) => (
          <Button type="link" size="small" icon={<EyeOutlined />} onClick={() => setDetail(row)}>
            详情
          </Button>
        ),
      },
    ],
    [isMobile],
  );

  return (
    <div>
      <PageHeaderBar title={title} />
      <Space wrap style={{ marginBottom: 16 }}>
        <Input.Search
          allowClear
          placeholder="搜索报文/IP/Content-Type"
          style={{ width: isMobile ? '100%' : 280 }}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          onSearch={() => void load(1, pageSize)}
        />
        <Button type="primary" onClick={() => void load(1, pageSize)}>
          查询
        </Button>
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load(pageNo, pageSize)}>
          刷新
        </Button>
      </Space>
      <Table
        rowKey="id"
        loading={loading}
        columns={columns}
        dataSource={rows}
        scroll={{ x: 960 }}
        pagination={{
          current: pageNo,
          pageSize,
          total,
          showSizeChanger: true,
          onChange: (p, s) => void load(p, s),
        }}
      />
      <Modal
        title={`报文详情 #${detail?.id ?? ''}`}
        open={!!detail}
        onCancel={() => setDetail(null)}
        footer={[
          <Button
            key="copy"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(detail?.body || '');
                message.success('已复制原文');
              } catch {
                message.error('复制失败');
              }
            }}
          >
            复制原文
          </Button>,
          <Button key="close" type="primary" onClick={() => setDetail(null)}>
            关闭
          </Button>,
        ]}
        width={isMobile ? '96%' : 720}
        destroyOnClose
      >
        <Tooltip title={detail?.contentType || ''}>
          <div style={{ marginBottom: 8, color: '#666' }}>
            Content-Type: {detail?.contentType || '-'} ｜ IP: {detail?.clientIp || '-'} ｜{' '}
            {detail?.createdAt || '-'}
          </div>
        </Tooltip>
        <pre
          style={{
            margin: 0,
            maxHeight: 420,
            overflow: 'auto',
            padding: 12,
            background: '#f7f8fa',
            borderRadius: 8,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            fontSize: 12,
          }}
        >
          {formatBody(detail?.body)}
        </pre>
      </Modal>
    </div>
  );
}
