package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.dto.JdyConfigRequest;
import com.zuantan.dismantling.dto.JdyStatusResponse;
import com.zuantan.dismantling.dto.JdySyncResult;
import com.zuantan.dismantling.entity.JdyForm;
import com.zuantan.dismantling.entity.JdyFormData;
import com.zuantan.dismantling.service.AuthService;
import com.zuantan.dismantling.service.DictService;
import com.zuantan.dismantling.service.JdyBusinessDataService;
import com.zuantan.dismantling.service.JdyDashboardService;
import com.zuantan.dismantling.service.JdyMirrorStoreService;
import com.zuantan.dismantling.service.JdySyncService;
import com.zuantan.dismantling.service.PricingMirrorSyncService;
import com.zuantan.dismantling.service.SalesCodeService;
import com.zuantan.dismantling.service.SalesStatisticsService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.web.bind.annotation.*;

import javax.servlet.http.HttpServletRequest;
import javax.validation.Valid;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/jdy")
public class JdyController {

    private static final Logger log = LoggerFactory.getLogger(JdyController.class);

    private final JdySyncService jdySyncService;
    private final JdyBusinessDataService jdyBusinessDataService;
    private final JdyDashboardService jdyDashboardService;
    private final JdyMirrorStoreService jdyMirrorStoreService;
    private final DictService dictService;
    private final SalesStatisticsService salesStatisticsService;
    private final SalesCodeService salesCodeService;
    private final AuthService authService;
    /** 仅收车且 dashboard.pricing-mirror.enabled=true 时存在 */
    private final ObjectProvider<PricingMirrorSyncService> pricingMirrorSyncService;

    public JdyController(JdySyncService jdySyncService,
                         JdyBusinessDataService jdyBusinessDataService,
                         JdyDashboardService jdyDashboardService,
                         JdyMirrorStoreService jdyMirrorStoreService,
                         DictService dictService,
                         SalesStatisticsService salesStatisticsService,
                         SalesCodeService salesCodeService,
                         AuthService authService,
                         ObjectProvider<PricingMirrorSyncService> pricingMirrorSyncService) {
        this.jdySyncService = jdySyncService;
        this.jdyBusinessDataService = jdyBusinessDataService;
        this.jdyDashboardService = jdyDashboardService;
        this.jdyMirrorStoreService = jdyMirrorStoreService;
        this.dictService = dictService;
        this.salesStatisticsService = salesStatisticsService;
        this.salesCodeService = salesCodeService;
        this.authService = authService;
        this.pricingMirrorSyncService = pricingMirrorSyncService;
    }

    /** 仅超管与钉钉账号「刘欢」可触发简道云同步。 */
    private void requireJdySync(HttpServletRequest request) {
        authService.requireJdySyncPermission((Long) request.getAttribute("userId"));
    }

    @GetMapping("/status")
    public Result<JdyStatusResponse> status(
            @RequestParam(required = false) String source) {
        try {
            return Result.success(jdySyncService.getStatus(source));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/config")
    public Result<Void> updateConfig(@Valid @RequestBody JdyConfigRequest request) {
        try {
            jdySyncService.updateConfig(request);
            return Result.success("简道云配置已保存", null);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/forms/refresh")
    public Result<List<JdyForm>> refreshForms() {
        try {
            return Result.success(jdySyncService.refreshForms());
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/forms")
    public Result<List<JdyForm>> listForms() {
        return Result.success(jdySyncService.listForms());
    }

    /**
     * 全量同步。source=receipt 仅收车；source=pricing 仅议价；不传则双应用。
     */
    @PostMapping("/sync")
    public Result<JdySyncResult> syncAll(
            @RequestParam(required = false) String source,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncAllForms(source);
            jdyDashboardService.clearDashboardCache();
            // 镜像同步后投影字典（失败不影响主流程；不重复请求简道云）
            try {
                Map<String, Object> dictResult = dictService.projectFromMirror();
                log.info("简道云同步后字典投影完成: {}", dictResult);
            } catch (Exception ex) {
                log.warn("简道云同步后字典投影失败: {}", ex.getMessage());
            }
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/sync/{entryId}")
    public Result<Integer> syncOne(@PathVariable String entryId, HttpServletRequest request) {
        try {
            requireJdySync(request);
            Integer count = jdySyncService.syncOneForm(entryId);
            jdyDashboardService.clearDashboardCache();
            return Result.success(count);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/data")
    public Result<PageResult<List<JdyFormData>>> listData(
            @RequestParam(required = false) String entryId,
            @RequestParam(defaultValue = "1") int pageNo,
            @RequestParam(defaultValue = "20") int pageSize) {
        return Result.success(jdySyncService.listData(entryId, pageNo, pageSize));
    }

    @GetMapping("/data/{id}")
    public Result<JdyFormData> dataDetail(@PathVariable Long id) {
        return Result.error("简道云镜像已下线");
    }

    @GetMapping("/business/{bizKey}")
    public Result<PageResult<List<Map<String, Object>>>> businessData(
            @PathVariable String bizKey,
            @RequestParam(defaultValue = "1") int pageNo,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Long id,
            @RequestParam(required = false, defaultValue = "false") boolean slim,
            @RequestParam(required = false) String sortField,
            @RequestParam(required = false) String sortOrder,
            @RequestParam(required = false) String sorts,
            @RequestParam(required = false) String filters) {
        try {
            return Result.success(jdyBusinessDataService.listBusinessData(
                    bizKey, pageNo, pageSize, keyword, id, slim, sortField, sortOrder, filters, sorts));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 销售类单据下一编号（成品/配件审批单与台账）。
     * date 可选，默认当天（Asia/Shanghai）；建议传出货日期。
     */
    @GetMapping("/business/{bizKey}/next-code")
    public Result<Map<String, Object>> nextSalesCode(
            @PathVariable String bizKey,
            @RequestParam(required = false) String date) {
        try {
            return Result.success(salesCodeService.nextCode(bizKey, date));
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        } catch (RuntimeException e) {
            log.warn("生成销售编号失败 bizKey={}: {}", bizKey, e.getMessage());
            return Result.error(e.getMessage());
        }
    }

    /**
     * 业务收货：从简道云拉取并写入本地库，页面读库展示。
     * mode=auto（默认，有本地数据则增量）/ full（全量重新同步）。
     */
    @PostMapping("/business/receipt/sync")
    public Result<JdySyncResult> syncReceiptBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncReceiptBusinessForm(mode);
            jdyBusinessDataService.clearReceiptCache();
            jdyBusinessDataService.clearMappedListCache("receipt");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 查验照片：从简道云拉取并写入本地库，页面读库展示。
     */
    @PostMapping("/business/inspection-photo/sync")
    public Result<JdySyncResult> syncInspectionPhotoBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncInspectionPhotoBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("inspection-photo");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 异地车回车照片：从简道云拉取并写入本地库，页面读库展示。
     */
    @PostMapping("/business/vehicle-photo/sync")
    public Result<JdySyncResult> syncVehiclePhotoBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncVehiclePhotoBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("vehicle-photo");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 过磅查验：从简道云拉取并写入本地库，页面读库展示。
     */
    @PostMapping("/business/weighing-inspection/sync")
    public Result<JdySyncResult> syncWeighingInspection(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncWeighingInspectionForm(mode);
            jdyBusinessDataService.clearMappedListCache("weighing-inspection");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 报废车入库：从简道云拉取并写入本地库，页面读库展示。
     */
    @PostMapping("/business/scrapped-vehicle/sync")
    public Result<JdySyncResult> syncScrappedVehicleBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncScrappedVehicleBusinessForm(mode);
            jdyBusinessDataService.clearScrappedVehicleCache();
            jdyBusinessDataService.clearMappedListCache("scrapped-vehicle");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 挑顶照片：从简道云拉取并写入本地库，页面读库展示。
     */
    @PostMapping("/business/pick-top-photo/sync")
    public Result<JdySyncResult> syncPickTopPhotoBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncPickTopPhotoBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("pick-top-photo");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 拆解：从简道云拉取并写入本地库，页面读库展示。
     */
    @PostMapping("/business/disassembly/sync")
    public Result<JdySyncResult> syncDisassemblyBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncDisassemblyBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("disassembly");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 综合拆解：从简道云拉取并写入本地库，页面读库展示。
     */
    @PostMapping("/business/comprehensive-disassembly/sync")
    public Result<JdySyncResult> syncComprehensiveDisassemblyBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncComprehensiveDisassemblyBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("comprehensive-disassembly");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 业务结账：从简道云拉取并写入本地库，页面读库展示。
     */
    @PostMapping("/business/settlement/sync")
    public Result<JdySyncResult> syncSettlementBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncSettlementBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("settlement");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 业务结账付款申请：从简道云拉取并写入本地库；同步后会尝试把图片落到本地 images 目录。
     */
    @PostMapping("/business/payment-application/sync")
    public Result<JdySyncResult> syncPaymentApplicationBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncPaymentApplicationBusinessForm(mode);
            try {
                jdyBusinessDataService.downloadPaymentApplicationImages();
            } catch (Exception e) {
                log.warn("付款申请图片落盘跳过/失败: {}", e.getMessage());
            }
            jdyBusinessDataService.clearMappedListCache("payment-application");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 成品销售审批单：从简道云拉取并写入本地库。 */
    @PostMapping("/business/finished-product-approval/sync")
    public Result<JdySyncResult> syncFinishedProductApprovalBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncFinishedProductApprovalBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("finished-product-approval");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 成品销售台账：从简道云拉取并写入本地库。 */
    @PostMapping("/business/finished-product-ledger/sync")
    public Result<JdySyncResult> syncFinishedProductLedgerBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncFinishedProductLedgerBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("finished-product-ledger");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 配件销售审批单：从简道云拉取并写入本地库。 */
    @PostMapping("/business/part-approval/sync")
    public Result<JdySyncResult> syncPartApprovalBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncPartApprovalBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("part-approval");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 配件销售台账：从简道云拉取并写入本地库。 */
    @PostMapping("/business/part-ledger/sync")
    public Result<JdySyncResult> syncPartLedgerBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncPartLedgerBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("part-ledger");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 手续-回收证明：从简道云拉取并写入本地库。 */
    @PostMapping("/business/recycle-certificate/sync")
    public Result<JdySyncResult> syncRecycleCertificateBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncRecycleCertificateBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("recycle-certificate");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 手续-山西华成攒碳回收证明台账：从简道云拉取并写入本地库。 */
    @PostMapping("/business/recycle-certificate-daily/sync")
    public Result<JdySyncResult> syncRecycleCertificateDailyBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncRecycleCertificateDailyBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("recycle-certificate-daily");
            jdyDashboardService.clearDashboardCache();
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 过磅同步数据：从简道云拉取历史到本地（日常新数据走地磅直写开放接口）。 */
    @PostMapping("/business/weighing-sync/sync")
    public Result<JdySyncResult> syncWeighingSyncBusiness(
            @RequestParam(required = false, defaultValue = "auto") String mode,
            HttpServletRequest request) {
        try {
            requireJdySync(request);
            JdySyncResult result = jdySyncService.syncWeighingSyncBusinessForm(mode);
            jdyBusinessDataService.clearMappedListCache("weighing-sync");
            return Result.success(result);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 过磅同步：列表内改状态（待同步 / 已同步），写本地；简道云记录尽力同步。 */
    @PutMapping("/business/weighing-sync/{dataId}/status")
    public Result<Void> updateWeighingSyncStatus(
            @PathVariable String dataId,
            @RequestBody Map<String, String> body) {
        try {
            String status = body == null ? null : body.get("status");
            jdyBusinessDataService.updateWeighingSyncStatus(dataId, status);
            return Result.success("状态已更新", null);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 过磅同步：编辑镜像字段（编号 / 议价销户 / 吨位 / 状态），写本地库。 */
    @PutMapping("/business/weighing-sync/{dataId}")
    public Result<Void> updateWeighingSyncRecord(
            @PathVariable String dataId,
            @RequestBody Map<String, Object> body) {
        try {
            String code = body == null ? null : stringVal(body.get("code"));
            String negotiation = body == null ? null : stringVal(body.get("negotiation"));
            Object tonnage = body == null ? null : body.get("tonnage");
            String status = body == null ? null : stringVal(body.get("status"));
            jdyBusinessDataService.updateWeighingSyncRecord(dataId, code, negotiation, tonnage, status);
            return Result.success("已保存", null);
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/business/{bizKey}/fields")
    public Result<Map<String, Object>> businessFields(@PathVariable String bizKey) {
        try {
            return Result.success(jdyBusinessDataService.compareFields(bizKey));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/schemas/refresh")
    public Result<Integer> refreshSchemas() {
        try {
            return Result.success(jdyBusinessDataService.refreshAllSchemas());
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 成品销售统计（本日/本月/本年）：视图汇总成品销售审批单 + 成品销售台账。
     */
    @GetMapping("/sales-statistics/finished")
    public Result<Map<String, Object>> finishedSalesStatistics(
            @RequestParam(required = false) String productName,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate) {
        try {
            return Result.success(salesStatisticsService.getFinishedStatistics(productName, startDate, endDate));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 配件销售统计（本日/本月/本年）：视图汇总配件销售审批单 + 配件销售台账。
     */
    @GetMapping("/sales-statistics/part")
    public Result<Map<String, Object>> partSalesStatistics(
            @RequestParam(required = false) String productName,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate) {
        try {
            return Result.success(salesStatisticsService.getPartStatistics(productName, startDate, endDate));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

  /** 业务一览看板（对齐简道云 ERP 大屏） */
    @GetMapping("/dashboard/business-overview")
    public Result<Map<String, Object>> businessOverview(
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate) {
        try {
            return Result.success(jdyDashboardService.getBusinessOverview(year, startDate, endDate));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 数字化可视大屏统计 */
    @GetMapping("/dashboard/digital")
    public Result<Map<String, Object>> digitalDashboard(
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate,
            @RequestParam(required = false) String source) {
        try {
            return Result.success(jdyDashboardService.getDigitalDashboard(year, startDate, endDate, source));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /**
     * 华成攒碳合屏：手动把议价库 jdy_pricing_form_data 同步到收车库。
     * 仅收车进程且 dashboard.pricing-mirror.enabled=true 可用。
     */
    @PostMapping("/dashboard/sync-pricing-mirror")
    public Result<Map<String, Object>> syncPricingMirror() {
        PricingMirrorSyncService service = pricingMirrorSyncService.getIfAvailable();
        if (service == null) {
            return Result.error("议价镜像同步未启用（请确认收车实例且 dashboard.pricing-mirror.enabled=true）");
        }
        try {
            return Result.success(service.syncNow());
        } catch (RuntimeException e) {
            log.error("手动同步议价镜像失败: {}", e.getMessage(), e);
            return Result.error(e.getMessage());
        }
    }

    /** 最近同步记录 */
    @GetMapping("/sync/logs")
    public Result<List<Map<String, Object>>> syncLogs(
            @RequestParam(defaultValue = "20") int limit) {
        return Result.success(jdyMirrorStoreService.listRecentSyncLogs(Math.min(limit, 100)));
    }

    private static String stringVal(Object value) {
        if (value == null) {
            return null;
        }
        String s = String.valueOf(value).trim();
        return s.isEmpty() ? null : s;
    }
}
