package kr.co.im010.admin.ai;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import kr.co.im010.admin.audit.AuditService;
import kr.co.im010.admin.web.ApiException;
import kr.co.im010.core.content.UploadProperties;

/**
 * 이미지 업로드 (알뜰AI 썸네일 · 본문, 제휴사 로고). 파일 앞부분(시그니처)으로 형식을 확인하고 jpg · png · webp · gif 만 받는다
 * (SVG 는 스크립트를 담을 수 있어 받지 않음). 저장 이름은 무작위라 원래 파일 이름은 쓰지 않는다.
 * 저장 위치: {im010.upload.dir}/{folder}/yyyy/MM/{uuid}.{ext} → 주소 /uploads/{folder}/yyyy/MM/{uuid}.{ext} (folder: ai · partners)
 */
@Service
public class UploadService {

    private final UploadProperties props;
    private final AuditService audit;

    public UploadService(UploadProperties props, AuditService audit) {
        this.props = props;
        this.audit = audit;
    }

    /** 알뜰AI 이미지: {dir}/ai/yyyy/MM/... */
    public String saveImage(MultipartFile file) {
        return saveImage(file, "ai", AiPostAdminService.PROGRAM, "AI_IMAGE_UPLOAD");
    }

    /**
     * 이미지 저장. folder 아래 yyyy/MM/{uuid}.{ext} 로 저장하고 /uploads/... 주소를 돌려준다.
     * 같은 형식 검사 · 크기 제한을 쓰고, 감사 기록은 부르는 화면(program)과 action 으로 남긴다.
     */
    public String saveImage(MultipartFile file, String folder, String program, String auditAction) {
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("파일을 골라 주세요");
        }
        if (file.getSize() > props.maxBytes()) {
            throw ApiException.badRequest("이미지는 " + props.maxBytes() / 1024 / 1024 + "MB 이하여야 합니다");
        }
        byte[] head = new byte[12];
        try (InputStream in = file.getInputStream()) {
            int n = in.readNBytes(head, 0, head.length);
            String ext = imageType(head, n);
            if (ext == null) {
                throw ApiException.badRequest("jpg · png · webp · gif 이미지만 올릴 수 있습니다");
            }
            LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));
            String rel = "%s/%d/%02d/%s.%s".formatted(folder, today.getYear(), today.getMonthValue(), UUID.randomUUID(), ext);
            Path target = Path.of(props.dir()).toAbsolutePath().normalize().resolve(rel);
            Files.createDirectories(target.getParent());
            file.transferTo(target);
            audit.action(program, auditAction, "/uploads/" + rel, file.getSize() + " bytes");
            return "/uploads/" + rel;
        } catch (IOException e) {
            throw ApiException.badRequest("파일을 저장하지 못했습니다");
        }
    }

    /**
     * SNS 카드 이미지(png) · 쇼츠 영상(mp4) 저장: {dir}/sns/yyyy/MM/{uuid}.{ext} → /uploads/sns/... (CT-03 승인 때 백오피스 화면이 만들어 올린다).
     * 같은 크기 제한 (영상은 화면이 비트레이트를 낮춰 5MB 아래로 만든다).
     */
    public String saveSnsAsset(MultipartFile file, String program, String auditTarget) {
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("파일이 비어 있습니다");
        }
        if (file.getSize() > props.maxBytes()) {
            throw ApiException.badRequest("파일은 " + props.maxBytes() / 1024 / 1024 + "MB 이하여야 합니다");
        }
        byte[] head = new byte[12];
        try (InputStream in = file.getInputStream()) {
            int n = in.readNBytes(head, 0, head.length);
            String ext = imageType(head, n);
            if (!"png".equals(ext)) {
                ext = n >= 8 && head[4] == 'f' && head[5] == 't' && head[6] == 'y' && head[7] == 'p' ? "mp4" : null;
            }
            if (ext == null) {
                throw ApiException.badRequest("png 이미지 · mp4 영상만 올릴 수 있습니다");
            }
            LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));
            String rel = "sns/%d/%02d/%s.%s".formatted(today.getYear(), today.getMonthValue(), UUID.randomUUID(), ext);
            Path target = Path.of(props.dir()).toAbsolutePath().normalize().resolve(rel);
            Files.createDirectories(target.getParent());
            file.transferTo(target);
            audit.action(program, "SNS_ASSET_UPLOAD", auditTarget, "/uploads/" + rel + " · " + file.getSize() + " bytes");
            return "/uploads/" + rel;
        } catch (IOException e) {
            throw ApiException.badRequest("파일을 저장하지 못했습니다");
        }
    }

    /** 올린 파일이 실제로 있는지 (/uploads/... 주소 → 저장 폴더) */
    public boolean exists(String url) {
        if (url == null || !url.startsWith("/uploads/")) {
            return false;
        }
        Path root = Path.of(props.dir()).toAbsolutePath().normalize();
        Path p = root.resolve(url.substring("/uploads/".length())).normalize();
        return p.startsWith(root) && Files.isRegularFile(p);
    }

    /** 파일 시그니처로 형식 판단. 모르는 형식이면 null */
    static String imageType(byte[] h, int n) {
        if (n >= 3 && (h[0] & 0xff) == 0xFF && (h[1] & 0xff) == 0xD8 && (h[2] & 0xff) == 0xFF) {
            return "jpg";
        }
        if (n >= 8 && (h[0] & 0xff) == 0x89 && h[1] == 'P' && h[2] == 'N' && h[3] == 'G') {
            return "png";
        }
        if (n >= 6 && h[0] == 'G' && h[1] == 'I' && h[2] == 'F' && h[3] == '8') {
            return "gif";
        }
        if (n >= 12 && h[0] == 'R' && h[1] == 'I' && h[2] == 'F' && h[3] == 'F' && h[8] == 'W' && h[9] == 'E' && h[10] == 'B'
                && h[11] == 'P') {
            return "webp";
        }
        return null;
    }
}
