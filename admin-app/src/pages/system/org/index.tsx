import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Space, Table, Tag, Tree, Tooltip, message, Modal, Form, Input } from 'antd';
import { CloudSyncOutlined, ReloadOutlined, ColumnWidthOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { DataNode } from 'antd/es/tree';
import { listDeptTree, syncDeptsFromDingTalk, type DeptNode } from '@/api/depts';
import { listUsers } from '@/api/users';
import type { UserInfo } from '@/api/auth';
import { makeEditColumn } from '@/components/TableEditColumn';
import PageHeaderBar from '@/components/PageHeaderBar';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useListTableConfig } from '@/hooks/useListTableConfig';

const PAGE_LIST_KEY = 'system.org';

function toTreeData(nodes: DeptNode[]): DataNode[] {
  return nodes.map((n) => ({
    key: `dept-${n.id}`,
    title: (
      <span>
        {n.name}
        {n.status === 0 ? (
          <Tag color="default" style={{ marginLeft: 8 }}>
            已停用
          </Tag>
        ) : null}
        {n.dingtalkDeptId != null ? (
          <span style={{ color: '#999', marginLeft: 8, fontSize: 12 }}>#{n.dingtalkDeptId}</span>
        ) : null}
      </span>
    ),
    children: n.children?.length ? toTreeData(n.children) : undefined,
  }));
}

/** 扁平化供 Table 使用；必须去掉 children，否则 antd 会按树表再渲染子节点导致 key 重复 */
function flatten(nodes: DeptNode[], acc: DeptNode[] = []): DeptNode[] {
  for (const n of nodes) {
    const { children, ...rest } = n;
    acc.push(rest);
    if (children?.length) flatten(children, acc);
  }
  return acc;
}

/** 解析用户 deptIds：钉钉 ID 数组，或纯部门名称 */
function parseUserDeptBinding(user: UserInfo): { dingIds: number[]; name?: string } {
  const raw = String(user.deptIds || '').trim();
  if (!raw) {
    return { dingIds: [], name: user.department || undefined };
  }
  if (raw.startsWith('[')) {
    try {
      const arr = JSON.parse(raw) as unknown[];
      const dingIds = arr
        .map((x) => Number(x))
        .filter((n) => Number.isFinite(n));
      return { dingIds, name: user.department || undefined };
    } catch {
      return { dingIds: [], name: raw };
    }
  }
  return { dingIds: [], name: raw };
}

function userBelongsToDept(user: UserInfo, dept: DeptNode): boolean {
  const { dingIds, name } = parseUserDeptBinding(user);
  if (dept.dingtalkDeptId != null && dingIds.includes(dept.dingtalkDeptId)) {
    return true;
  }
  if (name && name === dept.name) {
    return true;
  }
  return false;
}

const userColumns: ColumnsType<UserInfo> = [
  {
    title: '姓名',
    dataIndex: 'nickname',
    width: 100,
    ellipsis: true,
    render: (v?: string, r?: UserInfo) => v || r?.username || '-',
  },
  { title: '账号', dataIndex: 'username', width: 120, ellipsis: true },
  { title: '手机', dataIndex: 'phone', width: 110, ellipsis: true, render: (v?: string) => v || '-' },
  {
    title: '角色',
    dataIndex: 'role',
    width: 90,
    render: (role?: string) => {
      if (role === 'SUPER_ADMIN') return <Tag color="purple">超管</Tag>;
      if (role === 'INSPECTOR') return <Tag color="orange">查验员</Tag>;
      return <Tag>普通</Tag>;
    },
  },
];

export default function SystemOrgPage() {
  const isMobile = useIsMobile();
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [tree, setTree] = useState<DeptNode[]>([]);
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<DeptNode | null>(null);
  const [editForm] = Form.useForm();

  const handleEdit = (record: DeptNode) => {
    setEditing(record);
    editForm.setFieldsValue({ name: record.name });
    setEditOpen(true);
  };

  const handleEditOk = async () => {
    const values = await editForm.validateFields();
    const walk = (nodes: DeptNode[]): DeptNode[] =>
      nodes.map((n) =>
        n.id === editing?.id
          ? { ...n, ...values }
          : { ...n, children: n.children ? walk(n.children) : undefined },
      );
    setTree((prev) => walk(prev));
    message.success('修改成功（本地）');
    setEditOpen(false);
    setEditing(null);
  };

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [deptRes, userRes] = await Promise.all([
        listDeptTree(true),
        listUsers().catch(() => ({ data: [] as UserInfo[] })),
      ]);
      setTree(deptRes.data || []);
      setUsers(userRes.data || []);
    } catch {
      // interceptor
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSync = async (syncUsers: boolean) => {
    try {
      setSyncing(true);
      const res = await syncDeptsFromDingTalk(syncUsers);
      const r = res.data;
      message.success(r?.message || '同步完成');
      await load();
    } catch {
      // interceptor
    } finally {
      setSyncing(false);
    }
  };

  const flat = useMemo(() => flatten(tree), [tree]);

  const usersByDeptId = useMemo(() => {
    const map = new Map<number, UserInfo[]>();
    for (const dept of flat) {
      map.set(
        dept.id,
        users.filter((u) => userBelongsToDept(u, dept)),
      );
    }
    return map;
  }, [flat, users]);

  const boundUserCount = useMemo(() => {
    const seen = new Set<number>();
    usersByDeptId.forEach((list) => {
      list.forEach((u) => seen.add(u.id));
    });
    return seen.size;
  }, [usersByDeptId]);

  const defaultColumns: ColumnsType<DeptNode> = useMemo(
    () => [
      { title: '名称', dataIndex: 'name', width: 140, ellipsis: true },
      { title: '钉钉ID', dataIndex: 'dingtalkDeptId', width: 100 },
      {
        title: '人员',
        key: 'memberCount',
        width: 72,
        render: (_: unknown, record: DeptNode) => {
          const n = usersByDeptId.get(record.id)?.length ?? 0;
          return n > 0 ? <Tag color="blue">{n}</Tag> : <span style={{ color: '#bbb' }}>0</span>;
        },
      },
      {
        title: '状态',
        dataIndex: 'status',
        width: 80,
        render: (s?: number) => (s === 0 ? <Tag>停用</Tag> : <Tag color="green">启用</Tag>),
      },
      makeEditColumn<DeptNode>(handleEdit),
    ],
    [usersByDeptId],
  );

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    applyHeaderSort,
    } = useListTableConfig<DeptNode>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 420,
  });

  return (
    <div className="page-container">
      <PageHeaderBar
        title="组织架构"
        description="从钉钉通讯录同步部门与人员到本地库。若需按简道云权限分配菜单，请到「用户权限」页使用「同步钉钉+简道云权限」"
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
            <Button icon={<ReloadOutlined />} onClick={load} disabled={loading || syncing}>
              刷新
            </Button>
            <Button onClick={() => handleSync(false)} loading={syncing} disabled={loading}>
              仅同步部门
            </Button>
            <Button
              type="primary"
              icon={<CloudSyncOutlined />}
              onClick={() => handleSync(true)}
              loading={syncing}
              disabled={loading}
            >
              同步部门+人员
            </Button>
          </Space>
        }
      />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : 'minmax(240px, 1fr) minmax(360px, 1.4fr)',
          gap: isMobile ? 12 : 24,
        }}
      >
        <div style={{ background: '#fff', padding: 16, borderRadius: 8, minHeight: isMobile ? 240 : 360 }}>
          <div style={{ marginBottom: 12, fontWeight: 600 }}>部门树</div>
          {tree.length === 0 && !loading ? (
            <div style={{ color: '#999' }}>暂无数据，请先点击「同步部门+人员」</div>
          ) : (
            <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
              <Tree treeData={toTreeData(tree)} defaultExpandAll showLine />
            </div>
          )}
        </div>
        <div style={{ background: '#fff', padding: 16, borderRadius: 8 }}>
          <div style={{ marginBottom: 12, fontWeight: 600 }}>
            部门列表（{flat.length}）
            <span style={{ fontWeight: 400, color: '#888', marginLeft: 8 }}>
              已绑定人员 {boundUserCount}
            </span>
          </div>
          {columnVisibilityButton}
          <Table
            rowKey={(r) => `dept-${r.id}`}
            size="small"
            loading={loading}
            pagination={{
              pageSize: isMobile ? 8 : 12,
              size: isMobile ? 'small' : 'middle',
              simple: isMobile,
            }}
            dataSource={flat}
            columns={columns}
            components={tableComponents}
            scroll={{ x: scrollX }}
          sticky={sticky}
            expandable={{
              rowExpandable: () => true,
              expandedRowRender: (record) => {
                const members = usersByDeptId.get(record.id) || [];
                if (!members.length) {
                  return <div style={{ color: '#999', padding: '4px 0' }}>暂无绑定用户</div>;
                }
                return (
                  <Table
                    size="small"
                    pagination={false}
                    rowKey={(u) => `user-${u.id}`}
                    dataSource={members}
                    columns={userColumns}
                    scroll={{ x: 400 }}
                  />
                );
              },
            }}
          />
        </div>
      </div>

      <Modal
        title="编辑部门"
        open={editOpen}
        onOk={handleEditOk}
        onCancel={() => {
          setEditOpen(false);
          setEditing(null);
        }}
        width={720}
        destroyOnClose
      >
        <Form form={editForm} layout="vertical">
          <Form.Item name="name" label="名称" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
