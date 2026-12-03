package kr.co.im010.api.seo;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** https://www.im010.co.kr/rss.xml — nginx 가 이 주소만 api 로 넘긴다 (deploy/nginx/im010.conf) */
@RestController
public class RssController {

    private static final MediaType RSS_UTF8 = new MediaType("application", "rss+xml", StandardCharsets.UTF_8);
    private static final CacheControl CACHE = CacheControl.maxAge(10, TimeUnit.MINUTES).cachePublic();

    private final RssService service;

    public RssController(RssService service) {
        this.service = service;
    }

    // sitemap 과 같이 produces 는 두지 않는다 — 리더 · 브라우저의 Accept 가 무엇이든 406 없이 준다
    @GetMapping("/rss.xml")
    public ResponseEntity<String> rss() {
        return ResponseEntity.ok().cacheControl(CACHE).contentType(RSS_UTF8).body(service.xml());
    }
}
