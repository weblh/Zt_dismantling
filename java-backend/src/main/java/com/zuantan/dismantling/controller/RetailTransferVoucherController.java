package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.dto.RetailTransferBatchPushRequest;
import com.zuantan.dismantling.dto.RetailTransferExistCheckRequest;
import com.zuantan.dismantling.entity.RetailTransferVoucher;
import com.zuantan.dismantling.service.RetailTransferKingdeeExistService;
import com.zuantan.dismantling.service.RetailTransferKingdeeVoucherService;
import com.zuantan.dismantling.service.RetailTransferVoucherService;
import com.zuantan.dismantling.vo.KingdeeVoucherSaveResultVO;
import com.zuantan.dismantling.vo.RetailTransferExistResultVO;
import com.zuantan.dismantling.vo.RetailTransferImportResultVO;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/kingdee/retail-transfer")
public class RetailTransferVoucherController {

    private final RetailTransferVoucherService voucherService;
    private final RetailTransferKingdeeExistService existService;
    private final RetailTransferKingdeeVoucherService voucherWriteService;

    public RetailTransferVoucherController(RetailTransferVoucherService voucherService,
                                           RetailTransferKingdeeExistService existService,
                                           RetailTransferKingdeeVoucherService voucherWriteService) {
        this.voucherService = voucherService;
        this.existService = existService;
        this.voucherWriteService = voucherWriteService;
    }

    @PostMapping("/import")
    public Result<RetailTransferImportResultVO> importExcel(@RequestParam("file") MultipartFile file) {
        try {
            return Result.success(voucherService.importExcel(file));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 清空散户转字导入数据，便于按结账台账重导 */
    @PostMapping("/clear-imported")
    public Result<Map<String, Object>> clearImported() {
        int deleted = voucherService.clearAll();
        Map<String, Object> data = new HashMap<>();
        data.put("deleted", deleted);
        return Result.success("已清空散户台账 " + deleted + " 条", data);
    }

    @GetMapping("/items")
    public Result<PageResult<List<RetailTransferVoucher>>> listItems(
            @RequestParam(defaultValue = "1") int pageNo,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam(required = false) String counterpartyName,
            @RequestParam(required = false) String direction,
            @RequestParam(required = false) Boolean retailOnly,
            @RequestParam(required = false) String existStatus,
            @RequestParam(required = false) String tradeDateStart,
            @RequestParam(required = false) String tradeDateEnd) {
        return Result.success(voucherService.listItems(
                pageNo, pageSize, counterpartyName, direction, retailOnly, existStatus,
                tradeDateStart, tradeDateEnd));
    }

    @PostMapping("/check-kingdee-exists")
    public Result<RetailTransferExistResultVO> checkKingdeeExists(
            @RequestBody(required = false) RetailTransferExistCheckRequest request) {
        try {
            RetailTransferExistCheckRequest body =
                    request != null ? request : new RetailTransferExistCheckRequest();
            // ids 为空：扫描全部已导入散户台账（非仅当前页）
            RetailTransferExistResultVO result = existService.checkExists(
                    body.getIds(), body.getAccountId(), body.getRetailOnly());
            return Result.success("反写完成：金蝶已有转字 " + result.getExistsCount()
                    + " 条，未找到 " + result.getNotExistsCount() + " 条", result);
        } catch (RuntimeException e) {
            return Result.error("反写失败：" + e.getMessage());
        }
    }

    /** 将「未找到」台账按过磅日写入「转」字，并反写转字号；金蝶已存在的禁止写入 */
    @PostMapping("/batch-push-kingdee-voucher")
    public Result<KingdeeVoucherSaveResultVO> batchPushKingdeeVoucher(
            @RequestBody(required = false) RetailTransferBatchPushRequest request) {
        try {
            RetailTransferBatchPushRequest body =
                    request != null ? request : new RetailTransferBatchPushRequest();
            if (body.getIds() == null || body.getIds().isEmpty()) {
                return Result.error("请勾选「未找到」台账后再写入金蝶");
            }
            boolean dryRun = Boolean.TRUE.equals(body.getDryRun());
            KingdeeVoucherSaveResultVO result = voucherWriteService.pushBatch(
                    body.getIds(), body.getAccountId(), dryRun);
            if (dryRun) {
                return Result.success("试写校验通过（未真正写入金蝶）："
                        + (result.getItemCount() != null ? result.getItemCount() : 0) + " 条", result);
            }
            String label = result.getSavedMode() != null && result.getSavedMode().contains("multi")
                    ? (result.getVoucherNumber() != null ? result.getVoucherNumber() : "-")
                    : ("转" + (result.getVoucherNumber() != null ? result.getVoucherNumber() : ""));
            return Result.success("写入并反写转字号成功："
                    + (result.getItemCount() != null ? result.getItemCount() : 0)
                    + " 条，" + label, result);
        } catch (RuntimeException e) {
            return Result.error("写入金蝶失败：" + e.getMessage());
        }
    }

    /**
     * 联调：真写入一张后立刻从金蝶删除并清本地反写。
     * 用于验证写入链路，不留下凭证。
     */
    @PostMapping("/test-push-then-delete")
    public Result<KingdeeVoucherSaveResultVO> testPushThenDelete(
            @RequestBody(required = false) RetailTransferBatchPushRequest request) {
        try {
            RetailTransferBatchPushRequest body =
                    request != null ? request : new RetailTransferBatchPushRequest();
            if (body.getIds() == null || body.getIds().isEmpty()) {
                return Result.error("请指定要试写回滚的台账 id");
            }
            KingdeeVoucherSaveResultVO result = voucherWriteService.pushOneThenDelete(
                    body.getIds(), body.getAccountId());
            return Result.success("试写成功并已删除回滚", result);
        } catch (RuntimeException e) {
            return Result.error("试写回滚失败：" + e.getMessage());
        }
    }
}
