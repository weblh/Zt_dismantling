package com.zuantan.dismantling.controller;

import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.common.Result;
import com.zuantan.dismantling.dto.SalaryNotifyRequest;
import com.zuantan.dismantling.entity.SysUser;
import com.zuantan.dismantling.mapper.SysUserMapper;
import com.zuantan.dismantling.service.SalaryDetailService;
import com.zuantan.dismantling.vo.SalaryDetailImportResultVO;
import com.zuantan.dismantling.vo.SalaryDetailVO;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import javax.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/finance/salary-details")
public class SalaryDetailController {

    private final SalaryDetailService salaryDetailService;
    private final SysUserMapper sysUserMapper;

    public SalaryDetailController(SalaryDetailService salaryDetailService, SysUserMapper sysUserMapper) {
        this.salaryDetailService = salaryDetailService;
        this.sysUserMapper = sysUserMapper;
    }

    @PostMapping("/import")
    public Result<SalaryDetailImportResultVO> importExcel(@RequestParam("file") MultipartFile file,
                                                          @RequestParam(required = false) String periodYearMonth,
                                                          HttpServletRequest request) {
        try {
            requireFinance(request);
            return Result.success(salaryDetailService.importExcel(file, periodYearMonth));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/items")
    public Result<PageResult<List<SalaryDetailVO>>> listItems(
            @RequestParam(defaultValue = "1") int pageNo,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam(required = false) String periodYearMonth,
            @RequestParam(required = false) String employeeName,
            @RequestParam(required = false) String department,
            @RequestParam(required = false) Integer notifyStatus,
            HttpServletRequest request) {
        Long userId = currentUserId(request);
        SysUser user = userId == null ? null : sysUserMapper.selectById(userId);
        boolean finance = salaryDetailService.isFinanceViewer(user);
        return Result.success(salaryDetailService.listItems(
                pageNo, pageSize, periodYearMonth, employeeName, department, notifyStatus, userId, finance));
    }

    @GetMapping("/items/{id}")
    public Result<SalaryDetailVO> getDetail(@PathVariable Long id, HttpServletRequest request) {
        try {
            Long userId = currentUserId(request);
            SysUser user = userId == null ? null : sysUserMapper.selectById(userId);
            boolean finance = salaryDetailService.isFinanceViewer(user);
            return Result.success(salaryDetailService.getDetail(id, userId, finance));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    @GetMapping("/periods")
    public Result<List<String>> listPeriods(HttpServletRequest request) {
        requireFinance(request);
        return Result.success(salaryDetailService.listPeriods());
    }

    @PostMapping("/notify")
    public Result<Map<String, Object>> notify(@RequestBody SalaryNotifyRequest body, HttpServletRequest request) {
        try {
            requireFinance(request);
            return Result.success(salaryDetailService.sendNotify(body));
        } catch (RuntimeException e) {
            return Result.error(e.getMessage());
        }
    }

    private void requireFinance(HttpServletRequest request) {
        Long userId = currentUserId(request);
        SysUser user = userId == null ? null : sysUserMapper.selectById(userId);
        if (!salaryDetailService.isFinanceViewer(user)) {
            throw new RuntimeException("仅财务人员可操作工资明细导入/发送");
        }
    }

    private Long currentUserId(HttpServletRequest request) {
        Object attr = request.getAttribute("userId");
        if (attr instanceof Long) {
            return (Long) attr;
        }
        if (attr instanceof Number) {
            return ((Number) attr).longValue();
        }
        return null;
    }
}
