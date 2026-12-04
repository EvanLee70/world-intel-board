# World Intel Board

세계 뉴스/트렌드를 자동 수집(Bot1)·점수화 배치(Bot2)·상호연관성 예측(Bot3)하는
봇 파이프라인의 결과를 보여주는 정적 대시보드입니다.

- `index.html` — 화면 뼈대 + `AI_ITEMS`/`AI_LEARN_ITEMS` 배열 (Bot1이 추가, `deploy_webapp.py`가 정리. 배열은 이 파일에 한 줄에 한 항목으로 둡니다)
- `app.js`, `style.css` — 홈·섹션·랭킹·출처별·읽기·검색 보기 (주소 `#/...`)
- `data.json` — `deploy_webapp.py`가 회차마다 생성·커밋하는 데이터 (뉴스 항목 + 예측)
- 시험: `node --test tests/`

데이터는 Obsidian vault(`wiki/world/*.md`)에서 추출되며, 원본 자동화는
Hermes 에이전트의 `secondbrain_bots` 프로젝트가 담당합니다.
