package com.zuantan.dismantling.config;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zuantan.dismantling.entity.SysMenu;
import com.zuantan.dismantling.entity.SysRole;
import com.zuantan.dismantling.entity.SysRoleMenu;
import com.zuantan.dismantling.mapper.SysMenuMapper;
import com.zuantan.dismantling.mapper.SysRoleMapper;
import com.zuantan.dismantling.mapper.SysRoleMenuMapper;
import com.zuantan.dismantling.util.AppPermissionUtil;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * 首次启动注入默认菜单与角色；已有数据则跳过。
 */
@Component
@Order(20)
public class RbacSeedRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(RbacSeedRunner.class);

    private final SysMenuMapper menuMapper;
    private final SysRoleMapper roleMapper;
    private final SysRoleMenuMapper roleMenuMapper;

    @Value("${jiandaoyun.primary-source:receipt}")
    private String primarySource;

    public RbacSeedRunner(SysMenuMapper menuMapper, SysRoleMapper roleMapper, SysRoleMenuMapper roleMenuMapper) {
        this.menuMapper = menuMapper;
        this.roleMapper = roleMapper;
        this.roleMenuMapper = roleMenuMapper;
    }

    @Override
    public void run(ApplicationArguments args) {
        seedRoles();
        if (menuMapper.selectCount(null) == 0) {
            seedMenusAndBindings();
            log.info("RBAC 默认菜单与角色权限已初始化");
        } else {
            ensureSystemMenus();
            ensureInquiryMenus();
        }
        if (isPricingPrimary()) {
            // 议价实例不提供官网客服聊天
            hideCustomerServiceMenus();
        } else {
            ensureCustomerServiceMenus();
        }
    }

    private boolean isPricingPrimary() {
        return StringUtils.hasText(primarySource)
                && ("pricing".equalsIgnoreCase(primarySource.trim()) || "议价".equals(primarySource.trim()));
    }

    private void seedRoles() {
        ensureRole(AppPermissionUtil.ROLE_SUPER_ADMIN, "超级管理员", "拥有全部菜单与权限");
        ensureRole(AppPermissionUtil.ROLE_GONGCHENG, "共成用户", "广州华翔共成 / HCR 第二组织默认角色");
        ensureRole(AppPermissionUtil.ROLE_USER, "普通用户", "默认业务菜单");
        ensureRole(AppPermissionUtil.ROLE_INSPECTOR, "查验员", "偏生产/查验相关菜单");
        // 付款申请审批岗位（与 biz_process_assignee 角色码一致；人员绑定由 DatabaseMigrationRunner 挂超管）
        ensureRole("FINANCE", "财务审核", "付款申请财务审核岗");
        ensureRole("CFO", "财务总监", "付款申请财务总监岗");
        ensureRole("VICE_GM", "副总经理", "付款申请副总经理岗");
        ensureRole("GM", "总经理", "付款申请总经理岗");
        ensureRole("GC_GM", "共成总经理", "付款申请共成总经理岗");
    }

    private void ensureRole(String code, String name, String remark) {
        SysRole existing = roleMapper.selectOne(new LambdaQueryWrapper<SysRole>()
                .eq(SysRole::getCode, code).last("LIMIT 1"));
        if (existing != null) {
            return;
        }
        SysRole role = new SysRole();
        role.setCode(code);
        role.setName(name);
        role.setRemark(remark);
        role.setStatus(1);
        role.setCreatedAt(LocalDateTime.now());
        role.setUpdatedAt(LocalDateTime.now());
        roleMapper.insert(role);
    }

    private void seedMenusAndBindings() {
        List<Long> allMenuIds = new ArrayList<>();
        List<Long> systemMenuIds = new ArrayList<>();

        int order = 10;
        boolean pricing = StringUtils.hasText(primarySource)
                && ("pricing".equalsIgnoreCase(primarySource.trim()) || "议价".equals(primarySource.trim()));
        allMenuIds.add(menu(0L, pricing ? "议价数据大屏" : "华成攒碳大屏", "/home", "DashboardOutlined", "M", order++));
        if (!pricing) {
            allMenuIds.add(menu(0L, "收车数据大屏", "/home/receipt", "DashboardOutlined", "M", order++));
        }
        allMenuIds.add(menu(0L, "工作台", "/workbench", "AppstoreOutlined", "M", order++));

        // 基础放在业务上方
        Long basic = menu(0L, "基础", "basic", "DatabaseOutlined", "D", order++);
        allMenuIds.add(basic);
        allMenuIds.add(menu(basic, "业务员", "/basic/salesman", "UserOutlined", "M", 1));
        allMenuIds.add(menu(basic, "供应商基础资料", "/basic/supplier", "TeamOutlined", "M", 2));
        allMenuIds.add(menu(basic, "车辆型号", "/basic/vehicle-model", "CarOutlined", "M", 3));
        allMenuIds.add(menu(basic, "产品名称", "/basic/product-name", "TagOutlined", "M", 5));
        allMenuIds.add(menu(basic, "收款人信息", "/basic/payee-info", "PayCircleOutlined", "M", 6));
        allMenuIds.add(menu(basic, "生产人员", "/basic/staff", "UserOutlined", "M", 7));

        Long business = menu(0L, "业务", "business", "FolderOpenOutlined", "D", order++);
        allMenuIds.add(business);
        allMenuIds.add(menu(business, "业务收货", "/business/receipt", "ShoppingFilled", "M", 1));
        allMenuIds.add(menu(business, "异地车固照片", "/business/vehicle-photo", "PictureOutlined", "M", 2));
        allMenuIds.add(menu(business, "大板车业务结账", "/business/flatbed-settlement", "CarOutlined", "M", 3));
        allMenuIds.add(menu(business, "散户业务结账", "/business/settlement", "FileTextOutlined", "M", 4));
        allMenuIds.add(menu(business, "大板车业务结账付款申请", "/business/flatbed-payment-application", "PayCircleOutlined", "M", 5));
        allMenuIds.add(menu(business, "业务结账付款申请", "/business/payment-application", "PayCircleOutlined", "M", 6));
        allMenuIds.add(menu(business, "业务收车汇总统计", "/business/vehicle-receipt-summary", "BarChartOutlined", "M", 7));

        Long production = menu(0L, "生产", "production", "DatabaseOutlined", "D", order++);
        allMenuIds.add(production);
        allMenuIds.add(menu(production, "过磅同步数据", "/kingdee/voucher", "DatabaseOutlined", "M", 1));
        allMenuIds.add(menu(production, "过磅查验", "/production/weighing-inspection", "UserOutlined", "M", 2));
        allMenuIds.add(menu(production, "查验照片", "/production/inspection-photo", "HomeOutlined", "M", 3));
        allMenuIds.add(menu(production, "报废车入库", "/production/scrapped-vehicle", "WarningOutlined", "M", 4));
        allMenuIds.add(menu(production, "挑顶照片", "/production/pick-top-photo", "PictureOutlined", "M", 5));
        allMenuIds.add(menu(production, "拆解", "/production/disassembly", "SettingOutlined", "M", 6));
        allMenuIds.add(menu(production, "综合拆解", "/production/comprehensive-disassembly", "AppstoreOutlined", "M", 7));

        Long sales = menu(0L, "销售", "sales", "ShoppingOutlined", "D", order++);
        allMenuIds.add(sales);
        allMenuIds.add(menu(sales, "成品销售审批单", "/sales/finished-product-approval", "InboxOutlined", "M", 1));
        allMenuIds.add(menu(sales, "成品销售台账", "/sales/finished-product-ledger", "InboxOutlined", "M", 2));
        allMenuIds.add(menu(sales, "配件销售审批单", "/sales/part-approval", "InboxOutlined", "M", 3));
        allMenuIds.add(menu(sales, "配件销售台账", "/sales/part-ledger", "InboxOutlined", "M", 4));
        allMenuIds.add(menu(sales, "成品销售统计", "/sales/finished-product-statistics", "BarChartOutlined", "M", 5));
        allMenuIds.add(menu(sales, "配件销售统计", "/sales/part-statistics", "BarChartOutlined", "M", 6));

        Long inquiry = menu(0L, "询价", "inquiry", "MailOutlined", "D", order++);
        allMenuIds.add(inquiry);
        allMenuIds.add(menu(inquiry, "询价列表", "/inquiry/list", "UnorderedListOutlined", "M", 1));

        Long procedures = menu(0L, "手续", "procedures", "FileTextOutlined", "D", order++);
        allMenuIds.add(procedures);
        allMenuIds.add(menu(procedures, "回收证明", "recycle-certificate", "FileTextOutlined", "M", 1));
        allMenuIds.add(menu(procedures, "山西华成攒碳回收证明台账", "/agriculture/recycle-certificate-daily", "InboxOutlined", "M", 2));

        // 财务、钉钉置于最底部，紧挨系统管理上方
        Long finance = menu(0L, "财务", "finance", "AccountBookOutlined", "D", order++);
        allMenuIds.add(finance);
        allMenuIds.add(menu(finance, "工资明细", "/finance/salary-details", "PayCircleOutlined", "M", 1));
        Long kingdee = menu(finance, "金蝶", "kingdee", "AccountBookOutlined", "D", 2);
        allMenuIds.add(kingdee);
        allMenuIds.add(menu(kingdee, "账套配置", "/kingdee/account", "SettingOutlined", "M", 1));
        allMenuIds.add(menu(kingdee, "供应商", "/kingdee/supplier", "ShopOutlined", "M", 2));
        Long kingdeeWrite = menu(kingdee, "写入金蝶", "kingdee-write", "SendOutlined", "D", 3);
        allMenuIds.add(kingdeeWrite);
        allMenuIds.add(menu(kingdeeWrite, "银行流水", "/kingdee/bank-statement", "BankOutlined", "M", 1));
        allMenuIds.add(menu(kingdeeWrite, "台账转字号", "/kingdee/retail-transfer", "UserOutlined", "M", 2));

        Long dingtalk = menu(0L, "钉钉", "dingtalk", "SendOutlined", "D", order++);
        allMenuIds.add(dingtalk);
        allMenuIds.add(menu(dingtalk, "Stream通道", "/dingtalk", "DatabaseOutlined", "M", 1));
        allMenuIds.add(menu(dingtalk, "表单配置", "/dingtalk/form-config", "FormOutlined", "M", 2));
        allMenuIds.add(menu(dingtalk, "OA表单数据", "/dingtalk/oa-form-data", "FileTextOutlined", "M", 3));

        Long system = menu(0L, "系统管理", "system", "SafetyCertificateOutlined", "D", order++);
        systemMenuIds.add(system);
        systemMenuIds.add(menu(system, "用户权限", "/system/users", "TeamOutlined", "M", 1));
        systemMenuIds.add(menu(system, "组织架构", "/system/org", "ApartmentOutlined", "M", 2));
        systemMenuIds.add(menu(system, "角色权限", "/system/roles", "SafetyCertificateOutlined", "M", 3));
        systemMenuIds.add(menu(system, "菜单管理", "/system/menus", "AppstoreOutlined", "M", 4));
        systemMenuIds.add(menu(system, "共成权限配置", "/system/gongcheng-permissions", "SafetyCertificateOutlined", "M", 5));
        systemMenuIds.add(menu(system, "字典管理", "/system/dicts", "TagOutlined", "M", 6));
        systemMenuIds.add(menu(system, "回收站", "/system/recycle-bin", "DeleteOutlined", "M", 7));
        allMenuIds.addAll(systemMenuIds);

        // USER / INSPECTOR：全部业务菜单（不含系统管理）；超管不靠关联表
        List<Long> businessMenus = new ArrayList<>(allMenuIds);
        businessMenus.removeAll(systemMenuIds);
        bindMenus(AppPermissionUtil.ROLE_USER, businessMenus);
        bindMenus(AppPermissionUtil.ROLE_INSPECTOR, businessMenus);
    }

    /** 已有菜单库时，确保系统管理子菜单齐全 */
    private void ensureSystemMenus() {
        SysMenu system = menuMapper.selectOne(new LambdaQueryWrapper<SysMenu>()
                .eq(SysMenu::getPath, "system").last("LIMIT 1"));
        if (system == null) {
            system = new SysMenu();
            system.setParentId(0L);
            system.setName("系统管理");
            system.setPath("system");
            system.setIcon("SafetyCertificateOutlined");
            system.setMenuType("D");
            system.setSortOrder(900);
            system.setVisible(1);
            system.setStatus(1);
            system.setCreatedAt(LocalDateTime.now());
            system.setUpdatedAt(LocalDateTime.now());
            menuMapper.insert(system);
        }
        ensureChild(system.getId(), "用户权限", "/system/users", "TeamOutlined", 1);
        ensureChild(system.getId(), "组织架构", "/system/org", "ApartmentOutlined", 2);
        ensureChild(system.getId(), "角色权限", "/system/roles", "SafetyCertificateOutlined", 3);
        ensureChild(system.getId(), "菜单管理", "/system/menus", "AppstoreOutlined", 4);
        ensureChild(system.getId(), "共成权限配置", "/system/gongcheng-permissions", "SafetyCertificateOutlined", 5);
        ensureChild(system.getId(), "字典管理", "/system/dicts", "TagOutlined", 6);
        ensureChild(system.getId(), "回收站", "/system/recycle-bin", "DeleteOutlined", 7);
    }

    /** 已有菜单库时，补齐「询价」目录与列表页，并授权普通角色 */
    private void ensureInquiryMenus() {
        SysMenu inquiry = menuMapper.selectOne(new LambdaQueryWrapper<SysMenu>()
                .eq(SysMenu::getPath, "inquiry")
                .eq(SysMenu::getParentId, 0L)
                .last("LIMIT 1"));
        if (inquiry == null) {
            // 插在销售之后、手续之前
            Integer salesSort = null;
            SysMenu sales = menuMapper.selectOne(new LambdaQueryWrapper<SysMenu>()
                    .eq(SysMenu::getPath, "sales")
                    .eq(SysMenu::getParentId, 0L)
                    .last("LIMIT 1"));
            if (sales != null) {
                salesSort = sales.getSortOrder();
            }
            int sort = salesSort != null ? salesSort + 1 : 50;
            Long inquiryId = menu(0L, "询价", "inquiry", "MailOutlined", "D", sort);
            inquiry = menuMapper.selectById(inquiryId);
        }
        if (inquiry == null) {
            return;
        }
        Long listId = ensureChildReturnId(inquiry.getId(), "询价列表", "/inquiry/list", "UnorderedListOutlined", 1);
        bindMenuToBusinessRoles(inquiry.getId());
        if (listId != null) {
            bindMenuToBusinessRoles(listId);
        }
        // 隐藏旧「系统管理 → 官网询价」
        SysMenu legacy = menuMapper.selectOne(new LambdaQueryWrapper<SysMenu>()
                .eq(SysMenu::getPath, "/system/website-inquiry").last("LIMIT 1"));
        if (legacy != null && (legacy.getVisible() == null || legacy.getVisible() == 1)) {
            legacy.setVisible(0);
            legacy.setUpdatedAt(LocalDateTime.now());
            menuMapper.updateById(legacy);
        }
    }

    private void ensureCustomerServiceMenus() {
        SysMenu root = menuMapper.selectOne(new LambdaQueryWrapper<SysMenu>()
                .eq(SysMenu::getPath, "customer-service")
                .eq(SysMenu::getParentId, 0L)
                .last("LIMIT 1"));
        if (root == null) {
            Integer inquirySort = null;
            SysMenu inquiry = menuMapper.selectOne(new LambdaQueryWrapper<SysMenu>()
                    .eq(SysMenu::getPath, "inquiry")
                    .eq(SysMenu::getParentId, 0L)
                    .last("LIMIT 1"));
            if (inquiry != null) {
                inquirySort = inquiry.getSortOrder();
            }
            int sort = inquirySort != null ? inquirySort + 1 : 55;
            Long rootId = menu(0L, "客服中心", "customer-service", "CustomerServiceOutlined", "D", sort);
            root = menuMapper.selectById(rootId);
        }
        if (root == null) {
            return;
        }
        if (root.getVisible() == null || root.getVisible() == 0) {
            root.setVisible(1);
            root.setUpdatedAt(LocalDateTime.now());
            menuMapper.updateById(root);
        }
        Long workspaceId = ensureChildReturnId(
                root.getId(), "客服工作台", "/customer-service/workspace", "MessageOutlined", 1);
        bindMenuToBusinessRoles(root.getId());
        if (workspaceId != null) {
            bindMenuToBusinessRoles(workspaceId);
        }
    }

    /** 议价库：隐藏客服聊天菜单（含从收车同步过来的菜单） */
    private void hideCustomerServiceMenus() {
        List<SysMenu> menus = menuMapper.selectList(new LambdaQueryWrapper<SysMenu>()
                .and(w -> w.eq(SysMenu::getPath, "customer-service")
                        .or().likeRight(SysMenu::getPath, "/customer-service")));
        int n = 0;
        for (SysMenu m : menus) {
            if (m.getVisible() == null || m.getVisible() == 1) {
                m.setVisible(0);
                m.setUpdatedAt(LocalDateTime.now());
                menuMapper.updateById(m);
                n++;
            }
        }
        if (n > 0) {
            log.info("议价实例已隐藏客服聊天菜单 {} 条", n);
        }
    }

    private void ensureChild(Long parentId, String name, String path, String icon, int sort) {
        ensureChildReturnId(parentId, name, path, icon, sort);
    }

    private Long ensureChildReturnId(Long parentId, String name, String path, String icon, int sort) {
        SysMenu existing = menuMapper.selectOne(new LambdaQueryWrapper<SysMenu>()
                .eq(SysMenu::getPath, path).last("LIMIT 1"));
        if (existing != null) {
            return existing.getId();
        }
        return menu(parentId, name, path, icon, "M", sort);
    }

    private void bindMenuToBusinessRoles(Long menuId) {
        if (menuId == null) {
            return;
        }
        for (String roleCode : new String[]{AppPermissionUtil.ROLE_USER, AppPermissionUtil.ROLE_INSPECTOR}) {
            SysRole role = roleMapper.selectOne(new LambdaQueryWrapper<SysRole>()
                    .eq(SysRole::getCode, roleCode).last("LIMIT 1"));
            if (role == null) {
                continue;
            }
            Long bound = roleMenuMapper.selectCount(new LambdaQueryWrapper<SysRoleMenu>()
                    .eq(SysRoleMenu::getRoleId, role.getId())
                    .eq(SysRoleMenu::getMenuId, menuId));
            if (bound != null && bound > 0) {
                continue;
            }
            SysRoleMenu rm = new SysRoleMenu();
            rm.setRoleId(role.getId());
            rm.setMenuId(menuId);
            roleMenuMapper.insert(rm);
        }
    }

    private void bindMenus(String roleCode, List<Long> menuIds) {
        SysRole role = roleMapper.selectOne(new LambdaQueryWrapper<SysRole>()
                .eq(SysRole::getCode, roleCode).last("LIMIT 1"));
        if (role == null) {
            return;
        }
        Long existing = roleMenuMapper.selectCount(new LambdaQueryWrapper<SysRoleMenu>()
                .eq(SysRoleMenu::getRoleId, role.getId()));
        if (existing != null && existing > 0) {
            return;
        }
        for (Long menuId : menuIds) {
            SysRoleMenu rm = new SysRoleMenu();
            rm.setRoleId(role.getId());
            rm.setMenuId(menuId);
            roleMenuMapper.insert(rm);
        }
    }

    private Long menu(Long parentId, String name, String path, String icon, String type, int sort) {
        SysMenu m = new SysMenu();
        m.setParentId(parentId == null ? 0L : parentId);
        m.setName(name);
        m.setPath(path);
        m.setIcon(icon);
        m.setMenuType(type);
        m.setSortOrder(sort);
        m.setVisible(1);
        m.setStatus(1);
        m.setCreatedAt(LocalDateTime.now());
        m.setUpdatedAt(LocalDateTime.now());
        menuMapper.insert(m);
        return m.getId();
    }
}
