import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import { PlusOutlined, EditOutlined, ColumnWidthOutlined, ReloadOutlined, CloudSyncOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { createUser, listUsers, syncUserPermissions, updateUser } from '@/api/users';
import type { UserInfo } from '@/api/auth';
import { APP_ENTRIES, type AppCode } from '@/config/apps';
import { useDepartmentOptions } from '@/config/departments';
import { listAssignableRoles, type RoleInfo } from '@/api/roles';
import PageHeaderBar from '@/components/PageHeaderBar';
import PageErrorBoundary from '@/components/PageErrorBoundary';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useListTableConfig } from '@/hooks/useListTableConfig';

const PAGE_LIST_KEY = 'system.users';

const APP_OPTIONS = APP_ENTRIES.map((a) => ({ label: a.name, value: a.code }));

/** 兼容后端偶发返回字符串 / 逗号串，避免 .map 崩溃导致白屏 */
function normalizeAppPermissions(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map(String).map((s) => s.trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return [];
    if (s.startsWith('[')) {
      try {
        const parsed = JSON.parse(s);
        return normalizeAppPermissions(parsed);
      } catch {
        /* fall through */
      }
    }
    return s.split(',').map((x) => x.trim()).filter(Boolean);
  }
  return [];
}

function normalizeUser(u: UserInfo): UserInfo {
  return {
    ...u,
    appPermissions: normalizeAppPermissions(u.appPermissions),
  };
}

function roleTag(role?: string, roleName?: string) {
  if (role === 'SUPER_ADMIN') return <Tag color="purple">超管</Tag>;
  if (role === 'INSPECTOR') return <Tag color="orange">{roleName || '查验员'}</Tag>;
  if (role === 'GONGCHENG') return <Tag color="cyan">{roleName || '共成用户'}</Tag>;
  return <Tag>{roleName || role || '普通用户'}</Tag>;
}

function SystemUsersPageInner() {
  const isMobile = useIsMobile();
  const departmentOptions = useDepartmentOptions();
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [roleOptions, setRoleOptions] = useState<{ value: string; label: string }[]>([
    { value: 'USER', label: '普通用户' },
    { value: 'INSPECTOR', label: '查验员' },
  ]);
  const [roleNameMap, setRoleNameMap] = useState<Record<string, string>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<UserInfo | null>(null);
  const [createForm] = Form.useForm();
  const [editForm] = Form.useForm();

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const [userRes, roleRes] = await Promise.all([
        listUsers(),
        listAssignableRoles().catch(() => ({ data: [] as RoleInfo[] })),
      ]);
      setUsers((userRes.data || []).map(normalizeUser));
      const roles = roleRes.data || [];
      if (roles.length) {
        setRoleOptions(roles.map((r) => ({ value: r.code, label: r.name })));
        const map: Record<string, string> = { SUPER_ADMIN: '超管' };
        roles.forEach((r) => {
          map[r.code] = r.name;
        });
        setRoleNameMap(map);
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '加载用户列表失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSyncPermissions = () => {
    Modal.confirm({
      title: '同步钉钉组织与简道云权限？',
      width: 520,
      content: (
        <div>
          <p style={{ marginBottom: 8 }}>将依次执行：</p>
          <ol style={{ margin: 0, paddingLeft: 20 }}>
            <li>从钉钉通讯录同步部门与人员</li>
            <li>拉取简道云表单，与本系统菜单取交集（无对应菜单不赋权）</li>
            <li>按钉钉部门名 + 简道云企业角色名匹配后写入用户菜单</li>
          </ol>
          <p style={{ marginTop: 8, color: '#666' }}>超管不受影响；无部门/角色线索的用户仍走角色默认菜单。</p>
        </div>
      ),
      okText: '开始同步',
      cancelText: '取消',
      onOk: async () => {
        try {
          setSyncing(true);
          const res = await syncUserPermissions(true);
          message.success(res.data?.message || '同步完成');
          await load();
        } catch {
          // handled by request
        } finally {
          setSyncing(false);
        }
      },
    });
  };

  const handleCreate = async () => {
    const values = await createForm.validateFields();
    try {
      await createUser({
        username: values.username,
        password: values.password,
        nickname: values.nickname,
        phone: values.phone,
        role: values.role,
        department: values.department,
        appPermissions: normalizeAppPermissions(values.appPermissions),
      });
      message.success('用户已创建');
      setCreateOpen(false);
      createForm.resetFields();
      load();
    } catch {
      // handled
    }
  };

  const openEdit = useCallback((record: UserInfo) => {
    setEditing(record);
    editForm.setFieldsValue({
      nickname: record.nickname,
      phone: record.phone,
      role: record.role === 'SUPER_ADMIN' ? undefined : record.role || 'USER',
      department: record.department || undefined,
      appPermissions: normalizeAppPermissions(record.appPermissions),
      password: undefined,
    });
    setEditOpen(true);
  }, [editForm]);

  const handleEdit = async () => {
    if (!editing) return;
    const values = await editForm.validateFields();
    try {
      await updateUser(editing.id, {
        nickname: values.nickname,
        phone: values.phone ?? '',
        role: editing.role === 'SUPER_ADMIN' ? undefined : values.role,
        department: values.department,
        appPermissions:
          editing.role === 'SUPER_ADMIN'
            ? undefined
            : normalizeAppPermissions(values.appPermissions),
        password: values.password || undefined,
      });
      message.success('已更新');
      setEditOpen(false);
      setEditing(null);
      load();
    } catch {
      // handled
    }
  };

  const defaultColumns: ColumnsType<UserInfo> = useMemo(() => {
    const all: ColumnsType<UserInfo> = [
      { title: 'ID', dataIndex: 'id', width: 70 },
      { title: '用户名', dataIndex: 'username', width: 140, ellipsis: true },
      { title: '昵称', dataIndex: 'nickname', width: 100, ellipsis: true },
      {
        title: '手机号',
        dataIndex: 'phone',
        width: 120,
        render: (phone?: string) => phone || <span style={{ color: '#999' }}>-</span>,
      },
      {
        title: '部门',
        dataIndex: 'department',
        width: 140,
        ellipsis: true,
        render: (_: string, record: UserInfo) =>
          record.department || record.deptIds || <span style={{ color: '#999' }}>-</span>,
      },
      {
        title: '钉钉',
        dataIndex: 'dingtalkUserId',
        width: 80,
        render: (id?: string) =>
          id ? <Tag color="blue">已绑定</Tag> : <span style={{ color: '#999' }}>未绑</span>,
      },
      {
        title: '角色',
        dataIndex: 'role',
        width: 100,
        render: (role: string) => roleTag(role, roleNameMap[role]),
      },
      {
        title: '可访问应用',
        dataIndex: 'appPermissions',
        width: 220,
        render: (perms: unknown, record: UserInfo) => {
          if (record.role === 'SUPER_ADMIN') {
            return <Tag color="blue">全部应用</Tag>;
          }
          const list = normalizeAppPermissions(perms);
          if (!list.length) {
            return <span style={{ color: '#999' }}>无</span>;
          }
          return (
            <Space wrap size={[4, 4]}>
              {list.map((code) => {
                const name = APP_ENTRIES.find((a) => a.code === (code as AppCode))?.name || code;
                return (
                  <Tag key={code} color="geekblue">
                    {name}
                  </Tag>
                );
              })}
            </Space>
          );
        },
      },
      {
        title: '操作',
        key: 'action',
        width: 90,
        fixed: 'right',
        render: (_, record) => (
          <Button type="link" size="small" icon={<EditOutlined />} onClick={() => openEdit(record)}>
            编辑
          </Button>
        ),
      },
    ];
    if (!isMobile) return all;
    return all.filter((col) => {
      const key = String(('dataIndex' in col && col.dataIndex) || col.title || '');
      return !['ID', 'id', '钉钉', 'dingtalkUserId'].includes(key);
    });
  }, [isMobile, roleNameMap, openEdit]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    applyHeaderSort,
    } = useListTableConfig<UserInfo>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: isMobile ? 720 : 1100,
  });

  return (
    <div className="page-container">
      <PageHeaderBar
        title="用户权限"
        description="小程序使用「手机号 + 本地密码」登录；钉钉登录会按手机号自动合并同一账号。可一键同步：钉钉组织 + 简道云表单/角色 → 本系统菜单（无对应菜单不赋权）"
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
            <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>
              刷新
            </Button>
            <Tooltip title="拉取钉钉部门与人员，对照简道云表单与企业角色，按部门/角色名称匹配后写入用户菜单">
              <Button
                icon={<CloudSyncOutlined />}
                loading={syncing}
                onClick={handleSyncPermissions}
              >
                同步钉钉+简道云权限
              </Button>
            </Tooltip>
            <Button type="primary" icon={<PlusOutlined />} block={isMobile} onClick={() => setCreateOpen(true)}>
              新建用户
            </Button>
          </Space>
        }
      />

      {loadError ? (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="用户列表加载失败"
          description={loadError}
          action={
            <Button size="small" onClick={load}>
              重试
            </Button>
          }
        />
      ) : null}

      <Card size="small" styles={{ body: { padding: isMobile ? 8 : 16 } }}>
        {columnVisibilityButton}
          <Table
          rowKey="id"
          loading={loading}
          dataSource={users}
          columns={columns}
          components={tableComponents}
          scroll={{ x: scrollX }}
          sticky={sticky}
          locale={{ emptyText: loadError ? '加载失败' : '暂无用户' }}
          pagination={{
            size: isMobile ? 'small' : 'middle',
            simple: isMobile,
            showSizeChanger: !isMobile,
            showTotal: (total) => `共 ${total} 人`,
          }}
        />
      </Card>

      <Modal
        title="新建用户"
        open={createOpen}
        onOk={handleCreate}
        onCancel={() => {
          setCreateOpen(false);
          createForm.resetFields();
        }}
        destroyOnHidden
        width={720}
      >
        <Form form={createForm} layout="vertical" initialValues={{ appPermissions: ['receipt'], role: 'USER' }}>
          <Form.Item name="username" label="用户名" rules={[{ required: true, message: '请输入用户名' }]}>
            <Input placeholder="登录用户名" />
          </Form.Item>
          <Form.Item name="password" label="密码" rules={[{ required: true, message: '请输入密码' }]}>
            <Input.Password placeholder="初始密码（小程序同步使用）" />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[{ pattern: /^1\d{10}$/, message: '请输入 11 位手机号' }]}
            extra="小程序登录账号；钉钉通讯录同号会自动合并"
          >
            <Input placeholder="可选，建议填写" maxLength={11} />
          </Form.Item>
          <Form.Item name="nickname" label="昵称">
            <Input placeholder="显示名称" />
          </Form.Item>
          <Form.Item name="department" label="部门">
            <Select
              allowClear
              placeholder="请选择部门"
              options={departmentOptions}
              showSearch
              optionFilterProp="label"
            />
          </Form.Item>
          <Form.Item name="role" label="角色" rules={[{ required: true, message: '请选择角色' }]}>
            <Select options={roleOptions} />
          </Form.Item>
          <Form.Item name="appPermissions" label="可访问应用">
            <Checkbox.Group options={APP_OPTIONS} style={{ display: 'flex', flexDirection: 'column', gap: 8 }} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="编辑用户"
        open={editOpen}
        onOk={handleEdit}
        onCancel={() => {
          setEditOpen(false);
          setEditing(null);
        }}
        destroyOnHidden
        width={720}
      >
        <Form form={editForm} layout="vertical">
          <Form.Item name="nickname" label="昵称" rules={[{ required: true, message: '请输入昵称' }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[{ pattern: /^1\d{10}$/, message: '请输入 11 位手机号' }]}
            extra="小程序用此手机号 + 下方密码登录"
          >
            <Input placeholder="小程序登录手机号" maxLength={11} allowClear />
          </Form.Item>
          {editing?.role !== 'SUPER_ADMIN' && (
            <Form.Item name="department" label="部门">
              <Select
                allowClear
                placeholder="请选择部门"
                options={departmentOptions}
                showSearch
                optionFilterProp="label"
              />
            </Form.Item>
          )}
          {editing?.role !== 'SUPER_ADMIN' && (
            <>
              <Form.Item name="role" label="角色" rules={[{ required: true, message: '请选择角色' }]}>
                <Select options={roleOptions} />
              </Form.Item>
              <Form.Item name="appPermissions" label="可访问应用">
                <Checkbox.Group options={APP_OPTIONS} style={{ display: 'flex', flexDirection: 'column', gap: 8 }} />
              </Form.Item>
            </>
          )}
          <Form.Item
            name="password"
            label="重置密码"
            extra="留空则不修改。钉钉自动建档用户需在此设置密码后才能用小程序登录"
          >
            <Input.Password placeholder="新密码（可选）" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

export default function SystemUsersPage() {
  return (
    <PageErrorBoundary title="用户权限页异常">
      <SystemUsersPageInner />
    </PageErrorBoundary>
  );
}
