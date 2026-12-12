-- SNS 콘텐츠 (1단계): 요금제 데이터로 카드뉴스 · 쇼츠 초안을 자동으로 만들고, 백오피스에서 승인한 뒤 게시한다.
-- 초안은 배치(매일 07:00)나 백오피스 "지금 만들기"가 만든다. 카드 이미지 · 쇼츠 영상은 승인할 때 백오피스 화면이 만들어 올린다.
-- 2단계(페이스북 · 인스타그램 · 유튜브 자동 등록)는 승인된 콘텐츠의 card_urls · video_url · caption 을 그대로 쓴다.

CREATE TABLE sns_content (
    id               BIGSERIAL    PRIMARY KEY,
    kind             VARCHAR(10)  NOT NULL CHECK (kind IN ('WEEKLY', 'CHANGES', 'PREPAID')),
    source_key       VARCHAR(60)  NOT NULL,             -- 주제 (WEEKLY:2026-12-14 …). 반려되지 않은 것끼리는 겹치지 않는다
    title            VARCHAR(60)  NOT NULL,             -- 표지 큰 제목
    subtitle         VARCHAR(60),                       -- 표지 작은 제목
    basis_date       DATE         NOT NULL,             -- 가격 기준일 (카드 · 캡션에 표시)
    slides_json      TEXT         NOT NULL,             -- 요금제 장 [{planId, partnerName, planName, spec, line, priceMain, priceNote, badge}]
    excluded_json    TEXT         NOT NULL DEFAULT '[]', -- 초안에서 뺀 요금제와 이유 [{planId, label, reason}]
    more_count       INT          NOT NULL DEFAULT 0,   -- 카드에 다 못 담은 요금제 수 ("외 N개")
    caption          TEXT         NOT NULL,             -- 게시글 본문 (링크 안내 · 해시태그는 채널별로 붙인다)
    hashtags         TEXT[]       NOT NULL DEFAULT '{}', -- 첫 번째는 항상 '광고'
    link_path        VARCHAR(100) NOT NULL,             -- im010 연결 페이지 (/weekly · /new · /prepaid)
    campaign         VARCHAR(60)  NOT NULL,             -- utm_campaign
    status           VARCHAR(10)  NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reject_reason    VARCHAR(300),
    card_urls        TEXT[]       NOT NULL DEFAULT '{}', -- 승인 때 올린 카드 이미지 (/uploads/sns/...)
    video_url        VARCHAR(500),                      -- 승인 때 올린 쇼츠 영상
    posted_channels  TEXT[]       NOT NULL DEFAULT '{}', -- 게시 완료 표시 (FACEBOOK · INSTAGRAM · YOUTUBE)
    created_by       VARCHAR(50)  NOT NULL DEFAULT 'batch',
    updated_by       VARCHAR(50),
    approved_by      VARCHAR(50),
    approved_at      TIMESTAMPTZ,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);
-- 같은 주제로 초안이 두 번 만들어지지 않게. 반려한 주제는 [지금 만들기]로 다시 만들 수 있다
CREATE UNIQUE INDEX ux_sns_content_source ON sns_content (source_key) WHERE status <> 'REJECTED';
CREATE INDEX ix_sns_content_list ON sns_content (status, created_at DESC);

-- 백오피스 메뉴: 콘텐츠관리 > CT-03 SNS 콘텐츠관리 (수정 = 문구 · 게시 완료 표시, 승인 = 승인 · 반려)
INSERT INTO program (id, menu_group, name, path, sort_order, enabled, actions) VALUES
    ('CT-03', '콘텐츠관리', 'SNS 콘텐츠관리', '/contents/sns', 47, TRUE, '{VIEW,EDIT,APPROVE}');

INSERT INTO group_permission (group_id, program_id, actions)
SELECT g.id, p.program_id, p.actions::TEXT[]
FROM admin_group g
JOIN (VALUES
    ('CONTENT', 'CT-03', '{VIEW,EDIT,APPROVE}'),
    ('VIEWER',  'CT-03', '{VIEW}')
) AS p(group_code, program_id, actions) ON p.group_code = g.code;
