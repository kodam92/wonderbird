# 지도 데이터 만들기

`data/`는 아래 순서로 만든 결과물이다. 게임을 고칠 때는 다시 만들 필요가 없다.

1. `fetch.py` — Overture Maps 2026-12-16.0 (건물·도로·물·토지이용·지명) 내려받기 → `raw/`
2. 지형 타일 — `s3.amazonaws.com/elevation-tiles-prod/terrarium/13/{6986..6990}/{3176..3181}.png` → `dem/`
3. `sat.py` — Sentinel-2 2026-05-31 위성사진 → `raw/`
4. `prep.py`, `watermask.py`, `places.py` — 게임용 `data/`로 변환 (출력 경로 `OUT`은 환경에 맞게 수정)

높이 정보가 없는 건물은 같은 단지나 주변 건물 높이로 추정한다.

5. `prep2.py` — 입체 건물, 횡단보도·가로등·주차·가로수·간판 추가 (`fetch.py`로 `infra`, `part`, `seg2`도 필요). 이어서 `greens.py`로 단지 녹지 추가

## 들어갈 수 있는 건물 (rooms.bin)

`buildings.bin`을 다시 만들었다면 `rooms_find.py`, `rooms.py` 순서로 다시 실행합니다. `rooms_find.py`는 양쪽에 문을 낼 수 있고 문 앞이 12m 이상 트인 건물을 찾고, `rooms.py`는 종류와 이름을 붙입니다. `rooms_skip.json`은 게임 안에서 곧장 지나가 본 결과 나무나 건물에 막힌 곳의 목록입니다(번호는 `buildings.bin` 순서라, 건물 자료가 바뀌면 비우고 다시 확인해야 합니다).
