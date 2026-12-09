package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSONArray;
import com.alibaba.fastjson.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.dto.JdyConfigRequest;
import com.zuantan.dismantling.dto.JdyStatusResponse;
import com.zuantan.dismantling.dto.JdySyncResult;
import com.zuantan.dismantling.entity.JdyForm;
import com.zuantan.dismantling.entity.JdyFormData;
import com.zuantan.dismantling.entity.JdyPricingForm;
import com.zuantan.dismantling.entity.JdyPricingFormData;
import com.zuantan.dismantling.mapper.JdyFormDataMapper;
import com.zuantan.dismantling.mapper.JdyFormMapper;
import com.zuantan.dismantling.mapper.JdyPricingFormDataMapper;
import com.zuantan.dismantling.mapper.JdyPricingFormMapper;
import com.zuantan.dismantling.util.JdyBusinessForms;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

@Service
public class JdySyncService {

    private static final Logger log = LoggerFactory.getLogger(JdySyncService.class);

    private final JdyApiService jdyApiService;
    private final JdyFormMapper jdyFormMapper;
    private final JdyFormDataMapper jdyFormDataMapper;
    private final JdyPricingFormMapper jdyPricingFormMapper;
    private final JdyPricingFormDataMapper jdyPricingFormDataMapper;
    private final JdyMirrorStoreService jdyMirrorStoreService;
    private final BizRecordMetaService bizRecordMetaService;

    @Value("${jiandaoyun.corp-id:}")
    private String defaultCorpId;

    @Value("${jiandaoyun.agent-id:}")
    private String defaultAgentId;

    @Value("${jiandaoyun.scheduled.enabled:false}")
    private boolean defaultScheduledEnabled;

    @Value("${jiandaoyun.pricing-app-id:67ff16f5714711e0b87f173b}")
    private String pricingAppId;

    /**
     * 业务同步主来源：receipt=收车应用→jdy_form_data；pricing=议价应用→jdy_pricing_form_data。
     * 议价独立实例（application-bargain.yml）应配置为 pricing。
     */
    @Value("${jiandaoyun.primary-source:receipt}")
    private String primarySource;

    private volatile String runtimeCorpId;
    private volatile String runtimeAgentId;
    private volatile Boolean runtimeScheduledEnabled;

    private final AtomicBoolean syncInProgress = new AtomicBoolean(false);

    public JdySyncService(JdyApiService jdyApiService,
                          JdyFormMapper jdyFormMapper,
                          JdyFormDataMapper jdyFormDataMapper,
                          JdyPricingFormMapper jdyPricingFormMapper,
                          JdyPricingFormDataMapper jdyPricingFormDataMapper,
                          JdyMirrorStoreService jdyMirrorStoreService,
                          BizRecordMetaService bizRecordMetaService) {
        this.jdyApiService = jdyApiService;
        this.jdyFormMapper = jdyFormMapper;
        this.jdyFormDataMapper = jdyFormDataMapper;
        this.jdyPricingFormMapper = jdyPricingFormMapper;
        this.jdyPricingFormDataMapper = jdyPricingFormDataMapper;
        this.jdyMirrorStoreService = jdyMirrorStoreService;
        this.bizRecordMetaService = bizRecordMetaService;
    }

    public void updateConfig(JdyConfigRequest request) {
        if (StringUtils.hasText(request.getApiKey())) {
            jdyApiService.updateCredentials(request.getApiKey(), request.getAppId());
        } else if (StringUtils.hasText(request.getAppId())) {
            jdyApiService.updateCredentials(null, request.getAppId());
        }
        if (StringUtils.hasText(request.getCorpId())) {
            this.runtimeCorpId = request.getCorpId().trim();
        }
        if (StringUtils.hasText(request.getAgentId())) {
            this.runtimeAgentId = request.getAgentId().trim();
        }
        if (request.getScheduledEnabled() != null) {
            this.runtimeScheduledEnabled = request.getScheduledEnabled();
        }
    }

    public boolean isScheduledEnabled() {
        return runtimeScheduledEnabled != null ? runtimeScheduledEnabled : defaultScheduledEnabled;
    }

    public JdyStatusResponse getStatus() {
        return getStatus(null);
    }

    /**
     * @param source null/空=双应用合计；receipt=仅收车；pricing=仅议价
     */
    public JdyStatusResponse getStatus(String source) {
        String normalized = normalizeSource(source);
        JdyStatusResponse status = new JdyStatusResponse();
        status.setConfigured(jdyApiService.isConfigured());
        status.setCorpId(StringUtils.hasText(runtimeCorpId) ? runtimeCorpId : defaultCorpId);
        status.setAgentId(StringUtils.hasText(runtimeAgentId) ? runtimeAgentId : defaultAgentId);
        status.setApiKeyMasked(maskSecret(jdyApiService.getEffectiveApiKey()));
        status.setScheduledEnabled(isScheduledEnabled());

        if ("pricing".equals(normalized)) {
            String pricingId = resolvePricingAppId();
            status.setAppId(pricingId);
            status.setFormCount(safeCount(() -> jdyPricingFormMapper.selectCount(
                    new LambdaQueryWrapper<JdyPricingForm>().eq(JdyPricingForm::getAppId, pricingId))));
            status.setDataCount(safeCount(() -> jdyPricingFormDataMapper.selectCount(
                    new LambdaQueryWrapper<JdyPricingFormData>().eq(JdyPricingFormData::getAppId, pricingId))));
            status.setMessage("简道云镜像已下线");
            return status;
        }

        if ("receipt".equals(normalized)) {
            String receiptId = resolveReceiptAppId();
            status.setAppId(receiptId);
            status.setFormCount(safeCount(() -> jdyFormMapper.selectCount(
                    new LambdaQueryWrapper<JdyForm>().eq(JdyForm::getAppId, receiptId))));
            status.setDataCount(safeCount(() -> jdyFormDataMapper.selectCount(
                    new LambdaQueryWrapper<JdyFormData>().eq(JdyFormData::getAppId, receiptId))));
            status.setMessage("简道云镜像已下线");
            return status;
        }

        status.setAppId(jdyApiService.getEffectiveAppId());
        if (isPricingPrimary()) {
            // 议价实例只统计议价镜像，避免把收车镜像表计数带进来
            status.setFormCount(safeCount(() -> jdyPricingFormMapper.selectCount(null)));
            status.setDataCount(safeCount(() -> jdyPricingFormDataMapper.selectCount(null)));
        } else {
            status.setFormCount(safeCount(() -> jdyFormMapper.selectCount(null))
                    + safeCount(() -> jdyPricingFormMapper.selectCount(null)));
            status.setDataCount(safeCount(() -> jdyFormDataMapper.selectCount(null))
                    + safeCount(() -> jdyPricingFormDataMapper.selectCount(null)));
        }
        status.setMessage("简道云镜像已下线");
        return status;
    }

    private long safeCount(java.util.concurrent.Callable<Long> query) {
        try {
            Long value = query.call();
            return value == null ? 0L : value;
        } catch (Exception e) {
            return 0L;
        }
    }

    public List<JdyForm> refreshForms() {
        return new ArrayList<>();
    }

    public List<JdyForm> refreshFormsForApp(String appId) {
        return new ArrayList<>();
    }

    public JdySyncResult syncAllForms() {
        return offlineSyncResult();
    }

    /**
     * @param source null/空=双应用；receipt=仅收车；pricing=仅议价
     */
    public JdySyncResult syncAllForms(String source) {
        return offlineSyncResult();
    }

    /**
     * 仅同步「业务收货」一张表到 jdy_form_data，供收车页手动触发。
     * @param mode auto（默认，有本地数据则增量）/ full（全量）/ incremental（强制增量，无水位则全量）
     */
    public JdySyncResult syncReceiptBusinessForm(String mode) {
        return syncOneBusinessForm("receipt", "业务收货", mode);
    }

    public JdySyncResult syncReceiptBusinessForm() {
        return syncReceiptBusinessForm("auto");
    }

    /**
     * 仅同步「过磅同步数据」一张表到 jdy_form_data（历史迁移 / 兜底拉取）。
     * 日常新数据应由地磅上报直写入库，不必依赖本接口。
     */
    public JdySyncResult syncWeighingSyncBusinessForm(String mode) {
        return syncOneBusinessForm("weighing-sync", "过磅同步数据", mode);
    }

    public JdySyncResult syncWeighingSyncBusinessForm() {
        return syncWeighingSyncBusinessForm("auto");
    }

    /**
     * 仅同步「过磅查验」一张表到 jdy_form_data，供过磅查验页手动触发。
     */
    public JdySyncResult syncWeighingInspectionForm(String mode) {
        return syncOneBusinessForm("weighing-inspection", "过磅查验", mode);
    }

    public JdySyncResult syncWeighingInspectionForm() {
        return syncWeighingInspectionForm("auto");
    }

    /**
     * 仅同步「查验照片」一张表到 jdy_form_data，供查验照片页手动触发。
     */
    public JdySyncResult syncInspectionPhotoBusinessForm(String mode) {
        return syncOneBusinessForm("inspection-photo", "查验照片", mode);
    }

    public JdySyncResult syncInspectionPhotoBusinessForm() {
        return syncInspectionPhotoBusinessForm("auto");
    }

    /**
     * 仅同步「异地车回车照片」一张表到 jdy_form_data，供异地车照片页手动触发。
     */
    public JdySyncResult syncVehiclePhotoBusinessForm(String mode) {
        return syncOneBusinessForm("vehicle-photo", "异地车回车照片", mode);
    }

    public JdySyncResult syncVehiclePhotoBusinessForm() {
        return syncVehiclePhotoBusinessForm("auto");
    }

    /**
     * 仅同步「报废车入库」一张表到 jdy_form_data，供报废车入库页手动触发。
     */
    public JdySyncResult syncScrappedVehicleBusinessForm(String mode) {
        return syncOneBusinessForm("scrapped-vehicle", "报废车入库", mode);
    }

    public JdySyncResult syncScrappedVehicleBusinessForm() {
        return syncScrappedVehicleBusinessForm("auto");
    }

    /**
     * 仅同步「挑顶照片」一张表到 jdy_form_data，供挑顶照片页手动触发。
     */
    public JdySyncResult syncPickTopPhotoBusinessForm(String mode) {
        return syncOneBusinessForm("pick-top-photo", "挑顶照片", mode);
    }

    public JdySyncResult syncPickTopPhotoBusinessForm() {
        return syncPickTopPhotoBusinessForm("auto");
    }

    /**
     * 仅同步「拆解」一张表到 jdy_form_data，供拆解页手动触发。
     */
    public JdySyncResult syncDisassemblyBusinessForm(String mode) {
        return syncOneBusinessForm("disassembly", "拆解", mode);
    }

    public JdySyncResult syncDisassemblyBusinessForm() {
        return syncDisassemblyBusinessForm("auto");
    }

    /**
     * 仅同步「综合拆解」一张表到 jdy_form_data，供综合拆解页手动触发。
     */
    public JdySyncResult syncComprehensiveDisassemblyBusinessForm(String mode) {
        return syncOneBusinessForm("comprehensive-disassembly", "综合拆解", mode);
    }

    public JdySyncResult syncComprehensiveDisassemblyBusinessForm() {
        return syncComprehensiveDisassemblyBusinessForm("auto");
    }

    /**
     * 仅同步「业务结账」一张表到 jdy_form_data，供业务结账页手动触发。
     */
    public JdySyncResult syncSettlementBusinessForm(String mode) {
        return syncOneBusinessForm("settlement", "业务结账", mode);
    }

    public JdySyncResult syncSettlementBusinessForm() {
        return syncSettlementBusinessForm("auto");
    }

    /**
     * 仅同步「业务结账付款申请」一张表到 jdy_form_data，供付款申请页手动触发。
     */
    public JdySyncResult syncPaymentApplicationBusinessForm(String mode) {
        return syncOneBusinessForm("payment-application", "业务结账付款申请", mode);
    }

    public JdySyncResult syncPaymentApplicationBusinessForm() {
        return syncPaymentApplicationBusinessForm("auto");
    }

    /** 成品销售审批单 */
    public JdySyncResult syncFinishedProductApprovalBusinessForm(String mode) {
        return syncOneBusinessForm("finished-product-approval", "成品销售审批单", mode);
    }

    public JdySyncResult syncFinishedProductApprovalBusinessForm() {
        return syncFinishedProductApprovalBusinessForm("auto");
    }

    /** 成品销售台账 */
    public JdySyncResult syncFinishedProductLedgerBusinessForm(String mode) {
        return syncOneBusinessForm("finished-product-ledger", "成品销售台账", mode);
    }

    public JdySyncResult syncFinishedProductLedgerBusinessForm() {
        return syncFinishedProductLedgerBusinessForm("auto");
    }

    /** 配件销售审批单 */
    public JdySyncResult syncPartApprovalBusinessForm(String mode) {
        return syncOneBusinessForm("part-approval", "配件销售审批单", mode);
    }

    public JdySyncResult syncPartApprovalBusinessForm() {
        return syncPartApprovalBusinessForm("auto");
    }

    /** 配件销售台账 */
    public JdySyncResult syncPartLedgerBusinessForm(String mode) {
        return syncOneBusinessForm("part-ledger", "配件销售台账", mode);
    }

    public JdySyncResult syncPartLedgerBusinessForm() {
        return syncPartLedgerBusinessForm("auto");
    }

    /** 手续-回收证明 */
    public JdySyncResult syncRecycleCertificateBusinessForm(String mode) {
        return syncOneBusinessForm("recycle-certificate", "回收证明", mode);
    }

    public JdySyncResult syncRecycleCertificateBusinessForm() {
        return syncRecycleCertificateBusinessForm("auto");
    }

    /** 手续-山西华成攒碳回收证明台账 */
    public JdySyncResult syncRecycleCertificateDailyBusinessForm(String mode) {
        return syncOneBusinessForm("recycle-certificate-daily", "山西华成攒碳回收证明台账", mode);
    }

    public JdySyncResult syncRecycleCertificateDailyBusinessForm() {
        return syncRecycleCertificateDailyBusinessForm("auto");
    }

    private JdySyncResult syncOneBusinessForm(String bizKey, String label, String mode) {
        if (!syncInProgress.compareAndSet(false, true)) {
            throw new RuntimeException(label + "同步正在进行中，请稍后再试");
        }
        try {
            if (!jdyApiService.isConfigured()) {
                throw new RuntimeException("简道云 API 未配置，无法同步" + label);
            }
            // 议价实例 primary-source=pricing → 拉 67ff16f… 写入 jdy_pricing_form_data
            // 收车实例默认 receipt → 拉 65c1cb… 写入 jdy_form_data
            String appId = resolveBusinessSyncAppId();
            String entryId = JdyBusinessForms.entryIdOf(bizKey);
            if (!StringUtils.hasText(entryId)) {
                throw new RuntimeException(label + "表单 entryId 未配置");
            }
            boolean full = resolveFullSync(appId, entryId, mode);
            int upserted = doSyncOneForm(appId, entryId, full);
            JdySyncResult result = new JdySyncResult();
            result.setFormCount(1);
            result.setSuccessForms(1);
            result.setFailedForms(0);
            result.setUpsertedRows(upserted);
            String tableHint = isPricingApp(appId) ? "（议价→jdy_pricing_form_data）" : "（收车→jdy_form_data）";
            result.setMessage(label + (full ? "全量" : "增量") + "同步成功，写入/更新 " + upserted + " 条" + tableHint);
            return result;
        } finally {
            syncInProgress.set(false);
        }
    }

    /**
     * full → 全量；incremental → 有水位则增量否则全量；auto/空 → 本地有数据则增量否则全量。
     */
    private boolean resolveFullSync(String appId, String entryId, String mode) {
        String normalized = StringUtils.hasText(mode) ? mode.trim().toLowerCase() : "auto";
        if ("full".equals(normalized) || "all".equals(normalized)) {
            return true;
        }
        long localCount = countLocalFormData(appId, entryId);
        if (localCount <= 0) {
            return true;
        }
        if ("incremental".equals(normalized) || "incr".equals(normalized) || "auto".equals(normalized)) {
            return false;
        }
        // 未知 mode 按 auto
        return false;
    }

    private long countLocalFormData(String appId, String entryId) {
        if (isPricingApp(appId)) {
            Long count = jdyPricingFormDataMapper.selectCount(new LambdaQueryWrapper<JdyPricingFormData>()
                    .eq(JdyPricingFormData::getAppId, appId)
                    .eq(JdyPricingFormData::getEntryId, entryId));
            return count == null ? 0L : count;
        }
        Long count = jdyFormDataMapper.selectCount(new LambdaQueryWrapper<JdyFormData>()
                .eq(JdyFormData::getAppId, appId)
                .eq(JdyFormData::getEntryId, entryId));
        return count == null ? 0L : count;
    }

    private JdySyncResult offlineSyncResult() {
        JdySyncResult result = new JdySyncResult();
        result.setFormCount(0);
        result.setSuccessForms(0);
        result.setFailedForms(0);
        result.setUpsertedRows(0);
        result.setMessage("简道云镜像已下线，同步已停用");
        return result;
    }

    private JdySyncResult doSyncAllForms(String source) {
        LocalDateTime startedAt = LocalDateTime.now();
        List<String> appIds = resolveSyncAppIds(source);
        for (String appId : appIds) {
            refreshFormsForApp(appId);
        }
        List<JdyForm> forms = new ArrayList<>();
        for (String appId : appIds) {
            forms.addAll(listFormsByApp(appId));
        }
        JdySyncResult result = new JdySyncResult();
        result.setFormCount(forms.size());
        int success = 0;
        int failed = 0;
        int upserted = 0;
        for (JdyForm form : forms) {
            if (form.getStatus() != null && form.getStatus() == 0) {
                continue;
            }
            try {
                upserted += doSyncOneForm(form.getAppId(), form.getEntryId(), true);
                success++;
            } catch (Exception e) {
                failed++;
                log.warn("同步简道云表单失败: appId={}, entryId={}, name={}, err={}",
                        form.getAppId(), form.getEntryId(), form.getFormName(), e.getMessage());
                markFormSyncFailed(form.getAppId(), form.getEntryId(), form.getFormName(), e.getMessage());
            }
        }
        result.setSuccessForms(success);
        result.setFailedForms(failed);
        result.setUpsertedRows(upserted);
        String scopeLabel = "pricing".equals(source)
                ? "议价→jdy_pricing_form_data"
                : "receipt".equals(source)
                ? "收车→jdy_form_data"
                : "收车→jdy_form_data，议价→jdy_pricing_form_data";
        result.setMessage(String.format(
                "同步完成（%s）：表单 %d，成功 %d，失败 %d，写入/更新 %d 条",
                scopeLabel, result.getFormCount(), success, failed, upserted));
        jdyMirrorStoreService.logFullSync(result, startedAt);
        return result;
    }

    public int syncOneForm(String entryId) {
        return 0;
    }

    private int doSyncOneForm(String appId, String entryId, boolean full) {
        LocalDateTime startedAt = LocalDateTime.now();
        if (!StringUtils.hasText(appId)) {
            throw new RuntimeException("简道云 appId 未配置");
        }
        if (!StringUtils.hasText(entryId)) {
            throw new RuntimeException("entryId 不能为空");
        }
        FormMeta meta = findFormMeta(appId, entryId);
        String formName = meta != null && StringUtils.hasText(meta.formName) ? meta.formName : entryId;
        try {
            JSONObject filter = null;
            String since = null;
            if (!full) {
                since = resolveIncrementalSince(appId, entryId);
                if (!StringUtils.hasText(since)) {
                    full = true;
                } else {
                    filter = buildUpdateTimeSinceFilter(since);
                }
            }
            // 按页流式写入，避免 3 万+ 条（如查验照片）整表 JSONObject 常驻堆导致 OOM
            final int[] counts = {0, 0}; // remote, upserted
            LocalDateTime now = LocalDateTime.now();
            final boolean incremental = !full;
            jdyApiService.consumeFormData(appId, entryId, Integer.MAX_VALUE, filter, row -> {
                counts[0]++;
                if (upsertFormData(appId, entryId, formName, row, now)) {
                    counts[1]++;
                }
            });
            int remote = counts[0];
            int upserted = counts[1];
            String modeLabel = incremental ? "增量" : "全量";
            String msg = modeLabel + "同步成功，拉取 " + remote + " 条，写入/更新 " + upserted + " 条"
                    + (incremental && StringUtils.hasText(since) ? "（自 " + since + "）" : "");
            upsertFormMeta(appId, entryId, formName, now, msg);
            if (incremental) {
                // 增量只拉变更行，dataCount 用本地总数，避免被覆盖成「本次变更条数」
                updateFormDataCount(appId, entryId, (int) Math.min(countLocalFormData(appId, entryId), Integer.MAX_VALUE), now);
            } else {
                updateFormDataCount(appId, entryId, remote, now);
            }
            log.info("简道云表单{}同步完成: appId={}, entryId={}, name={}, remote={}, upserted={}, since={}, table={}",
                    modeLabel, appId, entryId, formName, remote, upserted, since,
                    isPricingApp(appId) ? "jdy_pricing_form_data" : "jdy_form_data");
            jdyMirrorStoreService.logSingleSync(entryId, formName, upserted, startedAt, "success", msg);
            return upserted;
        } catch (Exception e) {
            jdyMirrorStoreService.logSingleSync(entryId, formName, 0, startedAt, "failed", e.getMessage());
            markFormSyncFailed(appId, entryId, formName, e.getMessage());
            throw new RuntimeException(e.getMessage(), e);
        }
    }

    /** 本地最大 jdy_update_time，其次 last_sync_at。 */
    private String resolveIncrementalSince(String appId, String entryId) {
        if (isPricingApp(appId)) {
            JdyPricingFormData pricingLatest = jdyPricingFormDataMapper.selectOne(
                    new LambdaQueryWrapper<JdyPricingFormData>()
                            .eq(JdyPricingFormData::getAppId, appId)
                            .eq(JdyPricingFormData::getEntryId, entryId)
                            .isNotNull(JdyPricingFormData::getJdyUpdateTime)
                            .ne(JdyPricingFormData::getJdyUpdateTime, "")
                            .orderByDesc(JdyPricingFormData::getJdyUpdateTime)
                            .last("LIMIT 1"));
            if (pricingLatest != null && StringUtils.hasText(pricingLatest.getJdyUpdateTime())) {
                return pricingLatest.getJdyUpdateTime().trim();
            }
            JdyPricingForm pricingForm = jdyPricingFormMapper.selectOne(new LambdaQueryWrapper<JdyPricingForm>()
                    .eq(JdyPricingForm::getAppId, appId)
                    .eq(JdyPricingForm::getEntryId, entryId));
            if (pricingForm != null && pricingForm.getLastSyncAt() != null) {
                return pricingForm.getLastSyncAt().atOffset(ZoneOffset.UTC)
                        .format(DateTimeFormatter.ISO_INSTANT);
            }
            return null;
        }
        JdyFormData latest = jdyFormDataMapper.selectOne(new LambdaQueryWrapper<JdyFormData>()
                .eq(JdyFormData::getAppId, appId)
                .eq(JdyFormData::getEntryId, entryId)
                .isNotNull(JdyFormData::getJdyUpdateTime)
                .ne(JdyFormData::getJdyUpdateTime, "")
                .orderByDesc(JdyFormData::getJdyUpdateTime)
                .last("LIMIT 1"));
        if (latest != null && StringUtils.hasText(latest.getJdyUpdateTime())) {
            return latest.getJdyUpdateTime().trim();
        }
        JdyForm form = findReceiptForm(appId, entryId);
        if (form != null && form.getLastSyncAt() != null) {
            return form.getLastSyncAt().atOffset(ZoneOffset.UTC)
                    .format(DateTimeFormatter.ISO_INSTANT);
        }
        return null;
    }

    /**
     * 简道云 updateTime range：自上次水位到未来（含边界，会再 upsert 水位时刻那批）。
     */
    private JSONObject buildUpdateTimeSinceFilter(String since) {
        String end = Instant.now().plusSeconds(86400L).toString();
        JSONObject filter = new JSONObject();
        filter.put("rel", "and");
        JSONArray cond = new JSONArray();
        JSONObject timeCond = new JSONObject();
        timeCond.put("field", "updateTime");
        timeCond.put("type", "datetime");
        timeCond.put("method", "range");
        JSONArray value = new JSONArray();
        value.add(since);
        value.add(end);
        timeCond.put("value", value);
        cond.add(timeCond);
        filter.put("cond", cond);
        return filter;
    }

    private List<String> syncAppIds() {
        return resolveSyncAppIds(null);
    }

    private List<String> resolveSyncAppIds(String source) {
        if ("pricing".equals(source)) {
            return Collections.singletonList(resolvePricingAppId());
        }
        if ("receipt".equals(source)) {
            return Collections.singletonList(resolveReceiptAppId());
        }
        List<String> ids = new ArrayList<>();
        String receipt = resolveReceiptAppId();
        if (StringUtils.hasText(receipt)) {
            ids.add(receipt);
        }
        String pricing = resolvePricingAppId();
        if (StringUtils.hasText(pricing) && !ids.contains(pricing)) {
            ids.add(pricing);
        }
        return ids;
    }

    private String resolveReceiptAppId() {
        // 议价实例会把 jiandaoyun.app-id 配成议价应用；收车解析仍回落到常量，避免误把议价当收车
        if (isPricingPrimary()) {
            return JdyBusinessForms.APP_ID;
        }
        String primary = jdyApiService.getEffectiveAppId();
        return StringUtils.hasText(primary) ? primary.trim() : JdyBusinessForms.APP_ID;
    }

    private String resolvePricingAppId() {
        return StringUtils.hasText(pricingAppId) ? pricingAppId.trim() : JdyBusinessForms.PRICING_APP_ID;
    }

    /** 业务页同步实际使用的简道云 app_id */
    private String resolveBusinessSyncAppId() {
        if (isPricingPrimary()) {
            return resolvePricingAppId();
        }
        return resolveReceiptAppId();
    }

    private boolean isPricingPrimary() {
        if (!StringUtils.hasText(primarySource)) {
            return false;
        }
        String s = primarySource.trim();
        return "pricing".equalsIgnoreCase(s) || "议价".equals(s);
    }

    /** receipt / pricing / null（双应用） */
    private String normalizeSource(String source) {
        if (!StringUtils.hasText(source)) {
            return null;
        }
        String s = source.trim().toLowerCase();
        if ("pricing".equals(s) || "议价".equals(source.trim())) {
            return "pricing";
        }
        if ("receipt".equals(s) || "收车".equals(source.trim())) {
            return "receipt";
        }
        throw new RuntimeException("source 仅支持 receipt 或 pricing");
    }

    private boolean isPricingApp(String appId) {
        String pricing = resolvePricingAppId();
        return StringUtils.hasText(appId) && appId.equals(pricing);
    }

    public List<JdyForm> listForms() {
        return new ArrayList<>();
    }

    private List<JdyForm> listFormsByApp(String appId) {
        if (isPricingApp(appId)) {
            List<JdyForm> views = new ArrayList<>();
            for (JdyPricingForm pf : jdyPricingFormMapper.selectList(
                    new LambdaQueryWrapper<JdyPricingForm>().eq(JdyPricingForm::getAppId, appId)
                            .orderByAsc(JdyPricingForm::getFormName))) {
                views.add(toJdyFormView(pf));
            }
            return views;
        }
        return jdyFormMapper.selectList(new LambdaQueryWrapper<JdyForm>()
                .eq(JdyForm::getAppId, appId).orderByAsc(JdyForm::getFormName));
    }

    private JdyForm toJdyFormView(JdyPricingForm pf) {
        JdyForm form = new JdyForm();
        form.setId(pf.getId());
        form.setAppId(pf.getAppId());
        form.setEntryId(pf.getEntryId());
        form.setFormName(pf.getFormName());
        form.setStatus(pf.getStatus());
        form.setDataCount(pf.getDataCount());
        form.setLastSyncAt(pf.getLastSyncAt());
        form.setLastSyncMessage(pf.getLastSyncMessage());
        form.setWidgetSchema(pf.getWidgetSchema());
        form.setCreatedAt(pf.getCreatedAt());
        form.setUpdatedAt(pf.getUpdatedAt());
        return form;
    }

    public PageResult<List<JdyFormData>> listData(String entryId, int pageNo, int pageSize) {
        return new PageResult<>(0L, new ArrayList<>());
    }

    public JdyFormData getDataDetail(Long id) {
        throw new RuntimeException("简道云镜像已下线");
    }

    private boolean upsertFormData(String appId, String entryId, String formName,
                                   JSONObject row, LocalDateTime now) {
        String dataId = firstNonBlank(row.getString("_id"), row.getString("data_id"));
        if (!StringUtils.hasText(dataId)) {
            return false;
        }
        JSONObject creator = row.getJSONObject("creator");
        String creatorName = creator != null ? creator.getString("name") : null;
        String creatorUsername = creator != null ? creator.getString("username") : null;
        String submitDate = extractSubmitDate(row);

        if (isPricingApp(appId)) {
            LambdaQueryWrapper<JdyPricingFormData> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(JdyPricingFormData::getAppId, appId)
                    .eq(JdyPricingFormData::getEntryId, entryId)
                    .eq(JdyPricingFormData::getDataId, dataId);
            JdyPricingFormData existing = jdyPricingFormDataMapper.selectOne(wrapper);
            if (existing == null) {
                JdyPricingFormData entity = new JdyPricingFormData();
                entity.setAppId(appId);
                entity.setEntryId(entryId);
                entity.setDataId(dataId);
                entity.setFormName(formName);
                entity.setCreatorName(creatorName);
                entity.setCreatorUsername(creatorUsername);
                entity.setJdyCreateTime(row.getString("createTime"));
                entity.setJdyUpdateTime(row.getString("updateTime"));
                entity.setSubmitDate(submitDate);
                entity.setRawData(row.toJSONString());
                entity.setSyncedAt(now);
                entity.setUpdatedAt(now);
                jdyPricingFormDataMapper.insert(entity);
                return true;
            }
            existing.setFormName(formName);
            existing.setCreatorName(creatorName);
            existing.setCreatorUsername(creatorUsername);
            existing.setJdyCreateTime(row.getString("createTime"));
            existing.setJdyUpdateTime(row.getString("updateTime"));
            existing.setSubmitDate(submitDate);
            existing.setRawData(row.toJSONString());
            existing.setSyncedAt(now);
            existing.setUpdatedAt(now);
            jdyPricingFormDataMapper.updateById(existing);
            return true;
        }

        LambdaQueryWrapper<JdyFormData> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyFormData::getAppId, appId)
                .eq(JdyFormData::getEntryId, entryId)
                .eq(JdyFormData::getDataId, dataId);
        JdyFormData existing = jdyFormDataMapper.selectOne(wrapper);
        if (existing == null) {
            JdyFormData entity = new JdyFormData();
            entity.setAppId(appId);
            entity.setEntryId(entryId);
            entity.setDataId(dataId);
            entity.setFormName(formName);
            entity.setCreatorName(creatorName);
            entity.setCreatorUsername(creatorUsername);
            entity.setJdyCreateTime(row.getString("createTime"));
            entity.setJdyUpdateTime(row.getString("updateTime"));
            entity.setSubmitDate(submitDate);
            entity.setRawData(row.toJSONString());
            entity.setSyncedAt(now);
            entity.setUpdatedAt(now);
            jdyFormDataMapper.insert(entity);
            rebuildSalesApprovalTimelineIfNeeded(entryId, dataId, row);
            return true;
        }
        existing.setFormName(formName);
        existing.setCreatorName(creatorName);
        existing.setCreatorUsername(creatorUsername);
        existing.setJdyCreateTime(row.getString("createTime"));
        existing.setJdyUpdateTime(row.getString("updateTime"));
        existing.setSubmitDate(submitDate);
        existing.setRawData(row.toJSONString());
        existing.setSyncedAt(now);
        existing.setUpdatedAt(now);
        jdyFormDataMapper.updateById(existing);
        rebuildSalesApprovalTimelineIfNeeded(entryId, dataId, row);
        return true;
    }

    private void rebuildSalesApprovalTimelineIfNeeded(String entryId, String dataId, JSONObject row) {
        String bizKey = null;
        if (entryId != null) {
            if (entryId.equals(JdyBusinessForms.entryIdOf("finished-product-approval"))) {
                bizKey = "finished-product-approval";
            } else if (entryId.equals(JdyBusinessForms.entryIdOf("part-approval"))) {
                bizKey = "part-approval";
            }
        }
        if (bizKey == null) {
            return;
        }
        try {
            bizRecordMetaService.rebuildSalesApprovalTimelineFromJdyRow(bizKey, dataId, row);
        } catch (Exception e) {
            log.warn("重建销售审批流程动态失败: bizKey={}, dataId={}, err={}", bizKey, dataId, e.getMessage());
        }
    }

    private void upsertFormMeta(String appId, String entryId, String formName,
                                LocalDateTime now, String message) {
        if (isPricingApp(appId)) {
            LambdaQueryWrapper<JdyPricingForm> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(JdyPricingForm::getAppId, appId).eq(JdyPricingForm::getEntryId, entryId);
            JdyPricingForm existing = jdyPricingFormMapper.selectOne(wrapper);
            if (existing == null) {
                JdyPricingForm form = new JdyPricingForm();
                form.setAppId(appId);
                form.setEntryId(entryId);
                form.setFormName(formName);
                form.setStatus(1);
                form.setDataCount(0);
                form.setLastSyncAt(message != null ? now : null);
                form.setLastSyncMessage(message);
                form.setCreatedAt(now);
                form.setUpdatedAt(now);
                jdyPricingFormMapper.insert(form);
                return;
            }
            if (StringUtils.hasText(formName)) {
                existing.setFormName(formName);
            }
            if (message != null) {
                existing.setLastSyncAt(now);
                existing.setLastSyncMessage(truncate(message, 500));
            }
            existing.setUpdatedAt(now);
            jdyPricingFormMapper.updateById(existing);
            return;
        }

        JdyForm existing = findReceiptForm(appId, entryId);
        if (existing == null) {
            JdyForm form = new JdyForm();
            form.setAppId(appId);
            form.setEntryId(entryId);
            form.setFormName(formName);
            form.setStatus(1);
            form.setDataCount(0);
            form.setLastSyncAt(message != null ? now : null);
            form.setLastSyncMessage(message);
            form.setCreatedAt(now);
            form.setUpdatedAt(now);
            jdyFormMapper.insert(form);
            return;
        }
        if (StringUtils.hasText(formName)) {
            existing.setFormName(formName);
        }
        if (message != null) {
            existing.setLastSyncAt(now);
            existing.setLastSyncMessage(truncate(message, 500));
        }
        existing.setUpdatedAt(now);
        jdyFormMapper.updateById(existing);
    }

    private void updateFormDataCount(String appId, String entryId, int count, LocalDateTime now) {
        if (isPricingApp(appId)) {
            LambdaQueryWrapper<JdyPricingForm> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(JdyPricingForm::getAppId, appId).eq(JdyPricingForm::getEntryId, entryId);
            JdyPricingForm form = jdyPricingFormMapper.selectOne(wrapper);
            if (form == null) {
                return;
            }
            form.setDataCount(count);
            form.setLastSyncAt(now);
            form.setUpdatedAt(now);
            jdyPricingFormMapper.updateById(form);
            return;
        }
        JdyForm form = findReceiptForm(appId, entryId);
        if (form == null) {
            return;
        }
        form.setDataCount(count);
        form.setLastSyncAt(now);
        form.setUpdatedAt(now);
        jdyFormMapper.updateById(form);
    }

    private void markFormSyncFailed(String appId, String entryId, String formName, String message) {
        LocalDateTime now = LocalDateTime.now();
        String msg = truncate("失败: " + message, 500);
        if (isPricingApp(appId)) {
            LambdaQueryWrapper<JdyPricingForm> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(JdyPricingForm::getAppId, appId).eq(JdyPricingForm::getEntryId, entryId);
            JdyPricingForm form = jdyPricingFormMapper.selectOne(wrapper);
            if (form == null) {
                return;
            }
            form.setLastSyncAt(now);
            form.setLastSyncMessage(msg);
            form.setUpdatedAt(now);
            jdyPricingFormMapper.updateById(form);
            return;
        }
        JdyForm form = findReceiptForm(appId, entryId);
        if (form == null || form.getId() == null) {
            return;
        }
        form.setLastSyncAt(now);
        form.setLastSyncMessage(msg);
        form.setUpdatedAt(now);
        jdyFormMapper.updateById(form);
    }

    private FormMeta findFormMeta(String appId, String entryId) {
        if (isPricingApp(appId)) {
            LambdaQueryWrapper<JdyPricingForm> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(JdyPricingForm::getAppId, appId).eq(JdyPricingForm::getEntryId, entryId);
            JdyPricingForm form = jdyPricingFormMapper.selectOne(wrapper);
            return form == null ? null : new FormMeta(form.getFormName());
        }
        JdyForm form = findReceiptForm(appId, entryId);
        return form == null ? null : new FormMeta(form.getFormName());
    }

    private JdyForm findReceiptForm(String appId, String entryId) {
        LambdaQueryWrapper<JdyForm> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(JdyForm::getAppId, appId).eq(JdyForm::getEntryId, entryId);
        return jdyFormMapper.selectOne(wrapper);
    }

    private static final class FormMeta {
        private final String formName;

        private FormMeta(String formName) {
            this.formName = formName;
        }
    }

    private String requireAppId() {
        String appId = jdyApiService.getEffectiveAppId();
        if (!StringUtils.hasText(appId)) {
            throw new RuntimeException("简道云 appId 未配置");
        }
        if (!jdyApiService.isConfigured()) {
            throw new RuntimeException("简道云 API Key 未配置");
        }
        return appId;
    }

    private String maskSecret(String secret) {
        if (!StringUtils.hasText(secret)) {
            return "";
        }
        if (secret.length() <= 8) {
            return "****";
        }
        return secret.substring(0, 4) + "****" + secret.substring(secret.length() - 4);
    }

    private String extractSubmitDate(JSONObject row) {
        String createTime = row.getString("createTime");
        if (StringUtils.hasText(createTime) && createTime.length() >= 10) {
            return createTime.substring(0, 10);
        }
        return null;
    }

    private String firstNonBlank(String... values) {
        if (values == null) {
            return null;
        }
        for (String value : values) {
            if (StringUtils.hasText(value)) {
                return value;
            }
        }
        return null;
    }

    private String truncate(String text, int max) {
        if (text == null) {
            return null;
        }
        return text.length() <= max ? text : text.substring(0, max);
    }
}
