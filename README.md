# 원더버드

실제 지도로 만든 수지·분당·광교를 새가 되어 날아다니는 3D 웹 게임입니다. 설치나 서버 없이 브라우저에서 실행됩니다.

- **새 6종**: 까치, 제비, 황조롱이, 백로, 원앙, 수리부엉이. 속도와 특기가 다릅니다.
- **이야기 모드**: 광교호수에서 출발해 광교산, 수지, 탄천, 정자, 판교를 지나 율동공원 둥지까지 6장.
- **자유 비행**: 명소 24곳 찾기.
- **규칙**: 건물·나무·땅·다리·물에 부딪히거나 참매에게 잡히면 목숨을 잃습니다.

## 조작

| | 컴퓨터 | 휴대폰 |
|---|---|---|
| 방향 | 방향키 / WASD / 마우스 끌기 | 화면 끌기 |
| 날갯짓(가속) | 스페이스 | 날갯짓 단추 |
| 감속(급선회) | Shift | 감속 단추 |
| 시점 / 소리 / 멈춤 | C / M / Esc | 멈춤 단추 |

## 내 컴퓨터에서 열기

`python3 -m http.server` 실행 후 `http://localhost:8000`. (파일을 두 번 눌러 여는 방식으로는 지도를 읽지 못합니다.)

## 실제와 다른 점

건물 51,289동의 위치와 모양, 도로, 하천, 지형은 실제 자료입니다. 건물 높이는 자료가 있는 약 8,800동만 실제 값이고 나머지는 추정입니다. 창문·간판·외벽 색과 나무 한 그루 한 그루의 위치는 만들어 낸 것입니다.

## 자료 출처

- 지도: © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright), [Overture Maps Foundation](https://overturemaps.org) (ODbL). `data/`의 지도 파생물도 ODbL을 따릅니다.
- 위성사진: Contains modified Copernicus Sentinel data 2026
- 지형: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen, SRTM 등)
- 3D 엔진: [three.js](https://threejs.org) (MIT)
