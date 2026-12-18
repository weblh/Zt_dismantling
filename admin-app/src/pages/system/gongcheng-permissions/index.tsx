import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Space,
  Table,
  Tag,
  Tree,
  Tooltip,
  message,
  Modal,
} from 'antd';
import {
  CloudSyncOutlined,
  ColumnWidthOutlined,
  ReloadOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { listUsers, updateUser } from '@/api/users';
import type { UserInfo } from '@/api/auth';
import { listRoles, updateRole, type RoleInfo } from '@/api/roles';
import { listMenuTree } from '@/api/menus';
import { menusToTreeData } from '@/utils/menuTree';
import { syncDeptsFromDingTalk } from '@/api/depts';
import PageHeaderBar from '@/components/PageHeaderBar';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useListTableConfig } from '@/hooks/useListTableConfig';

const PAGE_LIST_KEY = 'system.gongcheng-permissions';
const ROLE_CODE = 'GONGCHENG';

export default function GongchengPermissionsPage() {
  const isMobile = useIsMobile();
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [role, setRole] = useState<RoleInfo | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<number[]>([]);
  const [menuTreeData, setMenuTreeData] = useState<ReturnType<typeof menusToTreeData>>([]);
  const [users, setUsers] = useState<UserInfo[]>([]);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [roleRes, menuRes, userRes] = await Promise.all([
        listRoles(),
        listMenuTree(true),
        listUsers(),
      ]);
      const roles = roleRes.data || [];
      const gc = roles.find((r) => r.code === ROLE_CODE) || null;
      setRole(gc);
      setCheckedKeys(gc?.menuIds || []);
      setMenuTreeData(menusToTreeData(menuRes.data || []));
      setUsers((userRes.data || []).filter((u) => u.role === ROLE_CODE));
    } catch {
      // interceptor
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveMenus = async () => {
    if (!role) {
      message.error('未找到共成角色 GONGCHENG，请重启后端完成迁移');
      return;
    }
    try {
      setSaving(true);
      await updateRole(role.id, {
        code: role.code,
        name: role.name,
        remark: role.remark,
        menuIds: checkedKeys,
      });
      message.success('共成菜单权限已保存');
      void load();
    } catch {
      // interceptor
    } finally {
      setSaving(false);
    }
  };

  const handleSync = () => {
    Modal.confirm({
      title: '同步共成钉钉组织？',
      width: 520,
      content: (
        <div>
          <p>将使用第二组织（华翔共成 HCR）凭证拉取通讯录部门与人员。</p>
          <p style={{ color: '#888', marginBottom: 0 }}>
            新用户默认角色为「共成用户」；已有账号按手机号/钉钉 ID 合并，不覆盖超管。
          </p>
        </div>
      ),
      onOk: async () => {
        try {
          setSyncing(true);
          const res = await syncDeptsFromDingTalk(true, 'hcr');
          message.success(res.data?.message || '同步完成');
          void load();
        } catch {
          // interceptor
        } finally {
          setSyncing(false);
        }
      },
    });
  };

  const handleSetRole = async (user: UserInfo, roleCode: string) => {
    try {
      await updateUser(user.id, { role: roleCode });
      message.success('已更新角色');
      void load();
    } catch {
      // interceptor
    }
  };

  const defaultColumns: ColumnsType<UserInfo> = useMemo(
    () => [
      { title: '姓名', dataIndex: 'nickname', width: 120, ellipsis: true },
      { title: '用户名', dataIndex: 'username', width: 140, ellipsis: true },
      { title: '手机', dataIndex: 'phone', width: 120, ellipsis: true },
      {
        title: '部门',
        dataIndex: 'department',
        ellipsis: true,
        width: 160,
        render: (_: unknown, r: UserInfo) => r.department || r.deptIds || '-',
      },
      {
        title: '状态',
        dataIndex: 'status',
        width: 80,
        render: (v: number) =>
          v === 1 ? <Tag color="green">启用</Tag> : <Tag>停用</Tag>,
      },
      {
        title: '操作',
        key: 'action',
        width: 120,
        fixed: 'right',
        render: (_: unknown, record: UserInfo) => (
          <Button
            type="link"
            size="small"
            danger
            onClick={() => {
              Modal.confirm({
                title: `将「${record.nickname || record.username}」改为普通用户？`,
                onOk: () => handleSetRole(record, 'USER'),
              });
            }}
          >
            改为普通用户
          </Button>
        ),
      },
    ],
    [],
  );

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
  } = useListTableConfig<UserInfo>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: isMobile ? 640 : 900,
  });

  return (
    <div className="page-container">
      <PageHeaderBar
        title="共成权限配置"
        description="配置广州华翔共成（HCR）第二组织角色的可访问菜单；可从此处同步共成钉钉通讯录。主组织权限不受影响。"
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
            <Button
              icon={<CloudSyncOutlined />}
              loading={syncing}
              onClick={handleSync}
            >
              同步共成组织
            </Button>
            <Button
              type="primary"
              icon={<SaveOutlined />}
              loading={saving}
              onClick={() => void handleSaveMenus()}
            >
              保存菜单权限
            </Button>
          </Space>
        }
      />

      {!role ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="尚未创建角色 GONGCHENG"
          description="请重启后端以执行数据库迁移，或到「角色权限」手工新建编码为 GONGCHENG 的角色。"
        />
      ) : (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message={`当前角色：${role.name}（${role.code}）`}
          description={role.remark || '勾选下方菜单后点击「保存菜单权限」。共成用户登录后侧栏按此过滤。'}
        />
      )}

      <Card title="共成角色菜单" style={{ marginBottom: 16 }} loading={loading}>
        <div
          style={{
            maxHeight: isMobile ? 280 : 420,
            overflow: 'auto',
            border: '1px solid #f0f0f0',
            padding: 12,
            borderRadius: 8,
            WebkitOverflowScrolling: 'touch',
          }}
        >
          <Tree
            checkable
            defaultExpandAll
            treeData={menuTreeData}
            checkedKeys={checkedKeys}
            onCheck={(keys) => {
              const list = Array.isArray(keys) ? keys : keys.checked;
              setCheckedKeys(list.map((k) => Number(k)));
            }}
          />
        </div>
      </Card>

      <Card title={`共成用户（${users.length}）`}>
        {columnVisibilityButton}
        <Table
          rowKey="id"
          loading={loading}
          dataSource={users}
          columns={columns}
          components={tableComponents}
          scroll={{ x: scrollX }}
          sticky={sticky}
          pagination={{
            size: isMobile ? 'small' : 'middle',
            simple: isMobile,
            showSizeChanger: !isMobile,
          }}
        />
      </Card>
    </div>
  );
}
