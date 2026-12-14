-- SNS 시즌 콘텐츠: 금주의 요금 탭(영상많이 · 오래오래 · 선불은어때) 요금제에 시즌 테마 그림(크리스마스 산타 · 트리)을 입힌 카드 · 쇼츠.
-- 배치는 만들지 않고 백오피스 [지금 만들기]에서 테마 · 탭을 골라 만든다. 그림은 승인할 때 백오피스 화면이 theme 값으로 그린다.

ALTER TABLE sns_content DROP CONSTRAINT sns_content_kind_check;
ALTER TABLE sns_content ADD CONSTRAINT sns_content_kind_check CHECK (kind IN ('WEEKLY', 'CHANGES', 'PREPAID', 'SEASON'));

ALTER TABLE sns_content ADD COLUMN theme VARCHAR(20);   -- 시즌 테마 (XMAS_SANTA · XMAS_TREE). 시즌 콘텐츠에만 있다
ALTER TABLE sns_content ADD CONSTRAINT sns_content_theme_check CHECK ((kind = 'SEASON') = (theme IS NOT NULL));
