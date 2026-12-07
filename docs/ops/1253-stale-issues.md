# [1253 · 14] 자동 생성 이슈 226건 정리 — 준비만 해 둔 절차(실행은 소유자)

이 문서는 **실행하지 않은** 정리 절차다. 명령은 저장소 소유자 권한의 `gh`(REST 만 씀)로 그대로 붙여 넣으면 된다.

## 현황 (2026-12-07 REST 검색)

열린 이슈 226건 — 전부 `github-actions[bot]` 이 만든 것이다.

| 묶음 | 건수 | 기간 | 만든 곳 | 1253 이후 |
|---|---:|---|---|---|
| `Deploy failure <시각>` | 200건 남짓 | 08-24 ~ 12-06 | deploy.yml "Report deploy failure" | 실패마다 새 이슈 → **열린 `deploy-failure` 이슈 하나에 댓글**, 성공하면 자동 종료. 본문도 실패한 단계의 로그로(예전엔 대부분 `no log` — deploy.log 가 없는 단계에서 실패) |
| `[N19] AI 인용 모니터링 <날짜>` | 7+ | 09-01 ~ 12-01 | seo-routines.yml(월간) | 그대로 — 지난 달 것은 닫아도 된다 |
| `[N24] GSC 쿼리 갭 <월>` | 4+ | 09-01 ~ 12-01 | seo-routines.yml(월간) | 그대로 — 지난 달 것은 닫아도 된다 |
| `주간 운영 실측 위반: <주>` | 5 | 10-12 ~ 11-09 | weekly-review.yml | 러너(ubuntu-26.04 · Playwright 미지원) 고정으로 다시 돈다 |
| `E2E smoke failure` (`e2e-failure`) | 1 | 11-11 | e2e.yml | 같은 러너 문제 — 통과하면 워크플로가 스스로 닫는다 |

운영 경보는 앞으로 `ops-alert` 라벨 이슈 하나로 온다(1253 · 9). 아래 검색은 **오늘까지 만든 것만**(`created:<2026-12-08`) 고르고 `ops-alert` 는 빼므로, 그 이슈를 건드리지 않는다.

## 1) 목록 뽑기 — 닫기 전에 눈으로 확인

```bash
REPO=kdw1203-art/naezipnow
Q="repo:$REPO is:issue is:open author:app/github-actions created:<2026-12-08 -label:ops-alert"
gh api -X GET search/issues -f q="$Q" -f per_page=100 --paginate \
  --jq '.items[] | "\(.number)\t\(.created_at[:10])\t\(.title)"' > stale-issues.tsv
wc -l stale-issues.tsv    # 2026-12-07 기준 226
cut -f3 stale-issues.tsv | sed -E 's/[0-9T:-]+Z?$//' | sort | uniq -c | sort -rn
```

검색 API 는 분당 호출 상한이 낮다(2차 한도) — 위 명령은 3번만 부른다. `HTTP 403 secondary rate limit` 이면 몇 분 뒤 다시.

## 2) 묶음 이슈 하나 만들기

```bash
LIST=$(awk -F'\t' '{printf "- #%s · %s · %s\n", $1, $2, $3}' stale-issues.tsv)
BODY=$(cat <<EOF
자동 워크플로가 실패 · 점검마다 새로 연 이슈 $(wc -l < stale-issues.tsv)건을 닫고 이 이슈 하나로 모은다(1253 · 14).

왜 이렇게 쌓였나
- deploy.yml 실패 보고가 실패마다 새 이슈("Deploy failure <시각>")를 열었고, 본문은 대부분 "no log" 였다 — deploy.log 는 마지막 배포 단계에서만 생기는데 실패는 그 앞(빌드 · 링크 점검 · 장식 컨트롤 점검)에서 났다.
- E2E · 주간 실측은 ubuntu-latest 가 26.04 로 바뀐 뒤 Playwright 설치에서 매번 실패했다.
- 월간 SEO 루틴 이슈는 닫는 사람이 없었다.

바뀐 것
- 배포 실패: 열린 deploy-failure 이슈 하나에 댓글(실패한 단계 이름 + 그 단계 로그 끝) · 배포가 성공하면 자동 종료.
- 링크 점검이 본문 읽기 시간 초과로 통째로 죽던 문제(uncaught TimeoutError) 수정 — 느린 경로는 "응답없음"으로 센다.
- E2E · 주간 실측 러너 ubuntu-24.04 고정.
- 운영 경보: ops-alert 이슈 하나에 새 경보마다 댓글(경보 메일이 11-18 부터 SMTP 535 로 죽어 있다).

닫은 이슈 (not planned)
$LIST
EOF
)
TRACK=$(gh api "repos/$REPO/issues" -f title="[1253] 자동 생성 이슈 $(wc -l < stale-issues.tsv)건 정리 — 이 이슈 하나로 모음" -f body="$BODY" --jq .number)
echo "묶음 이슈 #$TRACK"
```

본문의 `#번호` 목록이 닫는 이슈마다 이 묶음 이슈로 가는 역링크를 남긴다(따로 댓글을 달지 않아도 찾아온다 · 알림 226통을 만들지 않는다).

## 3) 닫기

```bash
cut -f1 stale-issues.tsv | while read -r N; do
  gh api -X PATCH "repos/$REPO/issues/$N" -f state=closed -f state_reason=not_planned --silent && echo "closed #$N"
  sleep 1   # 쓰기는 1초 간격(2차 한도)
done
```

확인: 1)의 검색을 다시 돌려 0건이면 끝. 되돌리기: 같은 반복에서 `-f state=open` 으로.

## 다시 쌓이지 않게 (이미 반영 · 워크플로 파일은 docs/patches/1253-ops-alert-workflow.patch)

- deploy.yml · e2e.yml · synthetic.yml · ops-alert.yml — 열린 이슈가 있으면 새로 열지 않고(댓글 또는 건너뜀), deploy · e2e · synthetic 은 회복하면 자동 종료.
- weekly-review.yml 은 아직 주마다 새 제목(`주간 운영 실측 위반: <주>`)으로 연다 — 지난 주 것은 다음 주 이슈가 열릴 때 닫아도 된다.
- seo-routines.yml 월간 이슈는 할 일 목록이라 남겨 두는 것이 맞다 — 다 본 달은 닫는다.
