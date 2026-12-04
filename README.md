# World Intel Board

세계 뉴스/트렌드를 자동 수집(Bot1)·점수화 배치(Bot2)·상호연관성 예측(Bot3)하는
봇 파이프라인의 결과를 보여주는 정적 대시보드입니다.

- `index.html` — screen shell only. It holds no collected data.
- `app.js`, `style.css` — 홈·섹션·랭킹·출처별·읽기·검색 보기 (주소 `#/...`)
- `data.json` — written and committed by `deploy_webapp.py` each lap: `items`, `predictions`, `ai`, `learn`
- `ai_items.jsonl`, `ai_learn.jsonl` — AI news and AI learning entries, one JSON object per line. Bot1 appends; `deploy_webapp.py` validates and trims them.
- 시험: `node --test tests/`

데이터는 Obsidian vault(`wiki/world/*.md`)에서 추출되며, 원본 자동화는
Hermes 에이전트의 `secondbrain_bots` 프로젝트가 담당합니다.
