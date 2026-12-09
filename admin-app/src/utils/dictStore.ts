import {
  getLocalBizRows,
  addLocalBizRow,
  updateLocalBizRow,
  deleteLocalBizRows,
  formatBizDateTime,
  bizLocalStorageKey,
} from './localBizStore';
import { getStoredUser } from '@/config/apps';
import { listPayees, type PayeeRecord } from './payeeStore';
import {
  listSuppliers,
  createSupplier,
  updateSupplier,
  removeSuppliers,
  type SupplierRecord,
} from './supplierStore';

export type DictKey = 'supplier' | 'payee' | 'salesman' | 'vehicleModel' | 'warehouse' | 'productName' | 'staff';

export interface DictOption {
  value: string;
  label: string;
  raw?: Record<string, unknown>;
}

function meta() {
  const user = getStoredUser();
  const now = formatBizDateTime();
  return {
    submitter: user.nickname || user.username || '系统',
    submitTime: now,
    updateTime: now,
  };
}

/** ---------- 业务员 ---------- */
export interface SalesmanRecord {
  id: number;
  key: string;
  salesman: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

const SALESMAN_KEY = 'salesman';

export function listSalesmen(): SalesmanRecord[] {
  // 以 sys_dict / 简道云为准，不写演示种子（避免删除后 refresh 又冒出种子数据）
  return getLocalBizRows<SalesmanRecord>(SALESMAN_KEY);
}

export function createSalesman(salesman: string) {
  const id = Date.now();
  return addLocalBizRow<SalesmanRecord>(SALESMAN_KEY, { key: String(id), salesman, ...meta() });
}

export function updateSalesman(id: number, salesman: string) {
  return updateLocalBizRow<SalesmanRecord>(SALESMAN_KEY, id, { salesman, updateTime: formatBizDateTime() });
}

export function removeSalesmen(ids: number[]) {
  deleteLocalBizRows(SALESMAN_KEY, ids);
}

/** ---------- 车辆型号 ---------- */
export interface VehicleModelRecord {
  id: number;
  key: string;
  vehicleModel: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

const VEHICLE_MODEL_KEY = 'vehicle-model';

export function listVehicleModels(): VehicleModelRecord[] {
  return getLocalBizRows<VehicleModelRecord>(VEHICLE_MODEL_KEY);
}

export function createVehicleModel(vehicleModel: string) {
  const id = Date.now();
  return addLocalBizRow<VehicleModelRecord>(VEHICLE_MODEL_KEY, { key: String(id), vehicleModel, ...meta() });
}

export function updateVehicleModel(id: number, vehicleModel: string) {
  return updateLocalBizRow<VehicleModelRecord>(VEHICLE_MODEL_KEY, id, {
    vehicleModel,
    updateTime: formatBizDateTime(),
  });
}

export function removeVehicleModels(ids: number[]) {
  deleteLocalBizRows(VEHICLE_MODEL_KEY, ids);
}

/** ---------- 仓库 ---------- */
export interface WarehouseRecord {
  id: number;
  key: string;
  warehouseName: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

const WAREHOUSE_KEY = 'warehouse';

try {
  localStorage.removeItem(bizLocalStorageKey('warehouse'));
  localStorage.removeItem('biz-local-warehouse');
} catch {
  // ignore
}

export function listWarehouses(): WarehouseRecord[] {
  return getLocalBizRows<WarehouseRecord>(WAREHOUSE_KEY);
}

export function createWarehouse(warehouseName: string) {
  const id = Date.now();
  return addLocalBizRow<WarehouseRecord>(WAREHOUSE_KEY, { key: String(id), warehouseName, ...meta() });
}

export function updateWarehouse(id: number, warehouseName: string) {
  return updateLocalBizRow<WarehouseRecord>(WAREHOUSE_KEY, id, {
    warehouseName,
    updateTime: formatBizDateTime(),
  });
}

export function removeWarehouses(ids: number[]) {
  deleteLocalBizRows(WAREHOUSE_KEY, ids);
}

/** ---------- 产品名称 ---------- */
export interface ProductNameRecord {
  id: number;
  key: string;
  productName: string;
  proportion: number;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

const PRODUCT_NAME_KEY = 'product-name';

export function listProductNames(): ProductNameRecord[] {
  return getLocalBizRows<ProductNameRecord>(PRODUCT_NAME_KEY);
}

export function createProductName(input: { productName: string; proportion?: number }) {
  const id = Date.now();
  return addLocalBizRow<ProductNameRecord>(PRODUCT_NAME_KEY, {
    key: String(id),
    productName: input.productName,
    proportion: input.proportion ?? 0,
    ...meta(),
  });
}

export function updateProductName(id: number, patch: Partial<ProductNameRecord>) {
  return updateLocalBizRow<ProductNameRecord>(PRODUCT_NAME_KEY, id, {
    ...patch,
    updateTime: formatBizDateTime(),
  });
}

export function removeProductNames(ids: number[]) {
  deleteLocalBizRows(PRODUCT_NAME_KEY, ids);
}

/** ---------- 生产人员（司磅员/拆解员/查验员） ---------- */
export interface StaffRecord {
  id: number;
  key: string;
  staffName: string;
  roleType: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

const STAFF_KEY = 'staff';

export function listStaff(): StaffRecord[] {
  return getLocalBizRows<StaffRecord>(STAFF_KEY);
}

export function createStaff(input: { staffName: string; roleType?: string }) {
  const id = Date.now();
  return addLocalBizRow<StaffRecord>(STAFF_KEY, {
    key: String(id),
    staffName: input.staffName,
    roleType: input.roleType || '生产人员',
    ...meta(),
  });
}

export function updateStaff(id: number, patch: Partial<Pick<StaffRecord, 'staffName' | 'roleType'>>) {
  return updateLocalBizRow<StaffRecord>(STAFF_KEY, id, {
    ...patch,
    updateTime: formatBizDateTime(),
  });
}

export function removeStaff(ids: number[]) {
  deleteLocalBizRows(STAFF_KEY, ids);
}

/** 统一下拉选项：基础资料列表作为字典 */
export function getDictOptions(key: DictKey): DictOption[] {
  switch (key) {
    case 'supplier':
      return listSuppliers().map((r) => ({
        value: r.supplierName,
        label: r.supplierName,
        raw: r as unknown as Record<string, unknown>,
      }));
    case 'payee':
      return listPayees().map((r: PayeeRecord) => {
        const account = (r.payeeAccount || '').trim();
        const bank = r.openingBank || '未填开户行';
        return {
          value: account ? `${r.payeeUnit}|${account}` : r.payeeUnit,
          label: account
            ? `${r.payeeUnit} · ${account}（${bank}）`
            : `${r.payeeUnit}（${bank}）`,
          raw: r as unknown as Record<string, unknown>,
        };
      });
    case 'salesman':
      return listSalesmen().map((r) => ({
        value: r.salesman,
        label: r.salesman,
        raw: r as unknown as Record<string, unknown>,
      }));
    case 'vehicleModel':
      return listVehicleModels().map((r) => ({
        value: r.vehicleModel,
        label: r.vehicleModel,
        raw: r as unknown as Record<string, unknown>,
      }));
    case 'warehouse':
      return listWarehouses().map((r) => ({
        value: r.warehouseName,
        label: r.warehouseName,
        raw: r as unknown as Record<string, unknown>,
      }));
    case 'productName':
      return listProductNames().map((r) => ({
        value: r.productName,
        label: r.productName,
        raw: r as unknown as Record<string, unknown>,
      }));
    case 'staff':
      return listStaff().map((r) => ({
        value: r.staffName,
        label: `${r.staffName}（${r.roleType || '生产'}）`,
        raw: r as unknown as Record<string, unknown>,
      }));
    default:
      return [];
  }
}

export { listSuppliers, createSupplier, updateSupplier, removeSuppliers, listPayees };
export type { SupplierRecord, PayeeRecord };
