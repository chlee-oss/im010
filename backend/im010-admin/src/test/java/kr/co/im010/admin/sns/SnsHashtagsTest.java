package kr.co.im010.admin.sns;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;

import org.junit.jupiter.api.Test;

import kr.co.im010.admin.web.ApiException;

class SnsHashtagsTest {

    @Test
    void adTagAlwaysComesFirstAndHashSignsAreStripped() {
        assertEquals(List.of("광고", "알뜰폰", "im010"), SnsAdminService.hashtags(List.of("#알뜰폰", "광고", " im010 ", "", "#알뜰폰")));
        assertEquals(List.of("광고"), SnsAdminService.hashtags(null));
    }

    @Test
    void tagsWithSpacesOrSymbolsAreRejected() {
        assertThrows(ApiException.class, () -> SnsAdminService.hashtags(List.of("알뜰 폰")));
        assertThrows(ApiException.class, () -> SnsAdminService.hashtags(List.of("a|b")));
    }
}
