package kr.co.im010.admin.sns;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import kr.co.im010.admin.auth.Action;
import kr.co.im010.admin.auth.RequiresPermission;
import kr.co.im010.core.sns.SnsDrafts;

/** 콘텐츠관리: CT-03 SNS 콘텐츠관리 (1단계 — 자동 초안 · 승인 후 사람이 게시) */
@RestController
@RequestMapping("/admin/api/contents/sns")
public class SnsAdminController {

    public record RejectRequest(String reason) {
    }

    public record PostedRequest(List<String> channels) {
    }

    /** theme · tab 은 시즌(SEASON)일 때만 */
    public record GenerateRequest(String kind, String theme, String tab) {
    }

    private static final String CT03 = SnsAdminService.PROGRAM;

    private final SnsAdminService service;

    public SnsAdminController(SnsAdminService service) {
        this.service = service;
    }

    @GetMapping
    @RequiresPermission(program = CT03, action = Action.VIEW)
    public SnsAdminService.Page list(@RequestParam(required = false) String kind,
                                     @RequestParam(required = false) String status,
                                     @RequestParam(defaultValue = "1") int page) {
        return service.list(kind, status, page);
    }

    @GetMapping("/{id}")
    @RequiresPermission(program = CT03, action = Action.VIEW)
    public SnsAdminService.Detail detail(@PathVariable long id) {
        return service.detail(id);
    }

    @PutMapping("/{id}")
    @RequiresPermission(program = CT03, action = Action.EDIT)
    public SnsAdminService.Detail update(@PathVariable long id, @RequestBody SnsAdminService.TextRequest body) {
        return service.updateText(id, body);
    }

    @PostMapping("/{id}/assets")
    @RequiresPermission(program = CT03, action = Action.APPROVE)
    public Map<String, String> upload(@PathVariable long id, @RequestPart("file") MultipartFile file) {
        return Map.of("url", service.upload(id, file));
    }

    @PostMapping("/{id}/approve")
    @RequiresPermission(program = CT03, action = Action.APPROVE)
    public SnsAdminService.Detail approve(@PathVariable long id, @RequestBody SnsAdminService.ApproveRequest body) {
        return service.approve(id, body);
    }

    @PostMapping("/{id}/reject")
    @RequiresPermission(program = CT03, action = Action.APPROVE)
    public SnsAdminService.Detail reject(@PathVariable long id, @RequestBody RejectRequest body) {
        return service.reject(id, body.reason());
    }

    @PostMapping("/{id}/posted")
    @RequiresPermission(program = CT03, action = Action.EDIT)
    public SnsAdminService.Detail posted(@PathVariable long id, @RequestBody PostedRequest body) {
        return service.posted(id, body.channels());
    }

    @PostMapping("/generate")
    @RequiresPermission(program = CT03, action = Action.EDIT)
    public SnsDrafts.Result generate(@RequestBody GenerateRequest body) {
        return service.generate(body.kind(), body.theme(), body.tab());
    }
}
