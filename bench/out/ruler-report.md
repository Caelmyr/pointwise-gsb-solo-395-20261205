# Shutter Study — two-frame alignment report

## 1. Study setup
```json
{
  "scene": {
    "left": -10,
    "speed": 1.5,
    "barWidth": 4
  },
  "frameA": {
    "mode": "down",
    "exposure": 2,
    "stride": 0.5,
    "start": 0
  },
  "frameB": {
    "mode": "up",
    "exposure": 2,
    "stride": 0.5,
    "start": 14
  },
  "lampOnIntervals": [
    [
      0,
      13.75
    ],
    [
      24,
      30
    ]
  ],
  "referenceTime": 25,
  "alternateReferenceTime": 35
}
```

## 2. Frame A actual row readings (down scan, earlier frame)
Zero-area rows appear explicitly; `unlit` zeros are lamp-off artifacts, `dark` zeros are real zero-area measurements.

| row | start ms | end ms | lit ms | state | cropped | truncated | area px | centroid px | peak | evidence time ms |
|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 0.000 | 2.000 | 2.000 | dark | no | no | 0.000 | — | 0.000 | 1.000 |
| 1 | 0.500 | 2.500 | 2.000 | dark | no | no | 0.000 | — | 0.000 | 1.500 |
| 2 | 1.000 | 3.000 | 2.000 | dark | no | no | 0.000 | — | 0.000 | 2.000 |
| 3 | 1.500 | 3.500 | 2.000 | dark | no | no | 0.000 | — | 0.000 | 2.500 |
| 4 | 2.000 | 4.000 | 2.000 | dark | no | no | 0.000 | — | 0.000 | 3.000 |
| 5 | 2.500 | 4.500 | 2.000 | lit | yes | no | 0.094 | 0.500 | 0.094 | 3.500 |
| 6 | 3.000 | 5.000 | 2.000 | lit | yes | no | 0.375 | 0.611 | 0.333 | 4.000 |
| 7 | 3.500 | 5.500 | 2.000 | lit | yes | no | 0.844 | 0.821 | 0.583 | 4.500 |
| 8 | 4.000 | 6.000 | 2.000 | lit | yes | no | 1.500 | 1.056 | 0.833 | 5.000 |
| 9 | 4.500 | 6.500 | 2.000 | lit | yes | no | 2.250 | 1.329 | 0.990 | 5.500 |
| 10 | 5.000 | 7.000 | 2.000 | lit | yes | no | 2.958 | 1.669 | 0.958 | 6.000 |
| 11 | 5.500 | 7.500 | 2.000 | lit | yes | no | 3.490 | 2.106 | 0.990 | 6.500 |
| 12 | 6.000 | 8.000 | 2.000 | lit | yes | no | 3.833 | 2.630 | 1.000 | 7.000 |
| 13 | 6.500 | 8.500 | 2.000 | lit | yes | no | 3.990 | 3.260 | 0.990 | 7.500 |
| 14 | 7.000 | 9.000 | 2.000 | lit | no | no | 4.000 | 4.000 | 0.958 | 8.000 |
| 15 | 7.500 | 9.500 | 2.000 | lit | no | no | 4.000 | 4.750 | 0.990 | 8.500 |
| 16 | 8.000 | 10.000 | 2.000 | lit | no | no | 4.000 | 5.500 | 1.000 | 9.000 |
| 17 | 8.500 | 10.500 | 2.000 | lit | no | no | 4.000 | 6.250 | 0.990 | 9.500 |
| 18 | 9.000 | 11.000 | 2.000 | lit | no | no | 4.000 | 7.000 | 0.958 | 10.000 |
| 19 | 9.500 | 11.500 | 2.000 | lit | no | no | 4.000 | 7.750 | 0.990 | 10.500 |
| 20 | 10.000 | 12.000 | 2.000 | lit | no | no | 4.000 | 8.500 | 1.000 | 11.000 |
| 21 | 10.500 | 12.500 | 2.000 | lit | no | no | 4.000 | 9.250 | 0.990 | 11.500 |
| 22 | 11.000 | 13.000 | 2.000 | lit | no | no | 4.000 | 10.000 | 0.958 | 12.000 |
| 23 | 11.500 | 13.500 | 2.000 | lit | no | no | 4.000 | 10.750 | 0.990 | 12.500 |
| 24 | 12.000 | 14.000 | 1.750 | lit | no | yes | 3.500 | 11.313 | 0.875 | 12.875 |
| 25 | 12.500 | 14.500 | 1.250 | lit | no | yes | 2.500 | 11.688 | 0.625 | 13.125 |
| 26 | 13.000 | 15.000 | 0.750 | lit | no | yes | 1.500 | 12.063 | 0.375 | 13.375 |
| 27 | 13.500 | 15.500 | 0.250 | lit | no | yes | 0.500 | 12.438 | 0.125 | 13.625 |
| 28 | 14.000 | 16.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 29 | 14.500 | 16.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 30 | 15.000 | 17.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 31 | 15.500 | 17.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 32 | 16.000 | 18.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 33 | 16.500 | 18.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 34 | 17.000 | 19.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 35 | 17.500 | 19.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 36 | 18.000 | 20.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 37 | 18.500 | 20.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 38 | 19.000 | 21.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 39 | 19.500 | 21.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 40 | 20.000 | 22.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 41 | 20.500 | 22.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 42 | 21.000 | 23.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 43 | 21.500 | 23.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 44 | 22.000 | 24.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 45 | 22.500 | 24.500 | 0.500 | lit | no | yes | 1.000 | 28.375 | 0.250 | 24.250 |
| 46 | 23.000 | 25.000 | 1.000 | lit | no | yes | 2.000 | 28.750 | 0.500 | 24.500 |
| 47 | 23.500 | 25.500 | 1.500 | lit | no | yes | 3.000 | 29.125 | 0.750 | 24.750 |

## 3. Frame B actual row readings (up scan, reverse rolling)

| row | start ms | end ms | lit ms | state | cropped | truncated | area px | centroid px | peak | evidence time ms |
|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 37.500 | 39.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 1 | 37.000 | 39.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 2 | 36.500 | 38.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 3 | 36.000 | 38.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 4 | 35.500 | 37.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 5 | 35.000 | 37.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 6 | 34.500 | 36.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 7 | 34.000 | 36.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 8 | 33.500 | 35.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 9 | 33.000 | 35.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 10 | 32.500 | 34.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 11 | 32.000 | 34.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 12 | 31.500 | 33.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 13 | 31.000 | 33.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 14 | 30.500 | 32.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 15 | 30.000 | 32.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 16 | 29.500 | 31.500 | 0.500 | lit | no | yes | 1.000 | 36.625 | 0.250 | 29.750 |
| 17 | 29.000 | 31.000 | 1.000 | lit | no | yes | 2.000 | 36.250 | 0.500 | 29.500 |
| 18 | 28.500 | 30.500 | 1.500 | lit | no | yes | 3.000 | 35.875 | 0.750 | 29.250 |
| 19 | 28.000 | 30.000 | 2.000 | lit | no | no | 4.000 | 35.500 | 1.000 | 29.000 |
| 20 | 27.500 | 29.500 | 2.000 | lit | no | no | 4.000 | 34.750 | 0.990 | 28.500 |
| 21 | 27.000 | 29.000 | 2.000 | lit | no | no | 4.000 | 34.000 | 0.958 | 28.000 |
| 22 | 26.500 | 28.500 | 2.000 | lit | no | no | 4.000 | 33.250 | 0.990 | 27.500 |
| 23 | 26.000 | 28.000 | 2.000 | lit | no | no | 4.000 | 32.500 | 1.000 | 27.000 |
| 24 | 25.500 | 27.500 | 2.000 | lit | no | no | 4.000 | 31.750 | 0.990 | 26.500 |
| 25 | 25.000 | 27.000 | 2.000 | lit | no | no | 4.000 | 31.000 | 0.958 | 26.000 |
| 26 | 24.500 | 26.500 | 2.000 | lit | no | no | 4.000 | 30.250 | 0.990 | 25.500 |
| 27 | 24.000 | 26.000 | 2.000 | lit | no | no | 4.000 | 29.500 | 1.000 | 25.000 |
| 28 | 23.500 | 25.500 | 1.500 | lit | no | yes | 3.000 | 29.125 | 0.750 | 24.750 |
| 29 | 23.000 | 25.000 | 1.000 | lit | no | yes | 2.000 | 28.750 | 0.500 | 24.500 |
| 30 | 22.500 | 24.500 | 0.500 | lit | no | yes | 1.000 | 28.375 | 0.250 | 24.250 |
| 31 | 22.000 | 24.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 32 | 21.500 | 23.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 33 | 21.000 | 23.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 34 | 20.500 | 22.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 35 | 20.000 | 22.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 36 | 19.500 | 21.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 37 | 19.000 | 21.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 38 | 18.500 | 20.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 39 | 18.000 | 20.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 40 | 17.500 | 19.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 41 | 17.000 | 19.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 42 | 16.500 | 18.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 43 | 16.000 | 18.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 44 | 15.500 | 17.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 45 | 15.000 | 17.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 46 | 14.500 | 16.500 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |
| 47 | 14.000 | 16.000 | 0.000 | unlit | no | no | 0.000 | — | 0.000 | — |

## 4. Fused ruler at reference time t0 = 25 ms

Status counts: dark-single=5, cropped=22, single-lit=2, confirmed=5, unproven=14

| row | status | lit sources | centroid at t0 px | residual px | traceable source |
|---|---|---|---|---|---|
| 0 | dark-single | A | — | — | A:dark window[0.000,2.000] evidence@1.000 area=0.000 centroid=— projected=— | B:unlit window[37.500,39.500] evidence@— area=0.000 centroid=— projected=— |
| 1 | dark-single | A | — | — | A:dark window[0.500,2.500] evidence@1.500 area=0.000 centroid=— projected=— | B:unlit window[37.000,39.000] evidence@— area=0.000 centroid=— projected=— |
| 2 | dark-single | A | — | — | A:dark window[1.000,3.000] evidence@2.000 area=0.000 centroid=— projected=— | B:unlit window[36.500,38.500] evidence@— area=0.000 centroid=— projected=— |
| 3 | dark-single | A | — | — | A:dark window[1.500,3.500] evidence@2.500 area=0.000 centroid=— projected=— | B:unlit window[36.000,38.000] evidence@— area=0.000 centroid=— projected=— |
| 4 | dark-single | A | — | — | A:dark window[2.000,4.000] evidence@3.000 area=0.000 centroid=— projected=— | B:unlit window[35.500,37.500] evidence@— area=0.000 centroid=— projected=— |
| 5 | cropped | A | 32.750 | — | A:lit(cropped) window[2.500,4.500] evidence@3.500 area=0.094 centroid=0.500 projected=32.750 | B:unlit window[35.000,37.000] evidence@— area=0.000 centroid=— projected=— |
| 6 | cropped | A | 32.111 | — | A:lit(cropped) window[3.000,5.000] evidence@4.000 area=0.375 centroid=0.611 projected=32.111 | B:unlit window[34.500,36.500] evidence@— area=0.000 centroid=— projected=— |
| 7 | cropped | A | 31.571 | — | A:lit(cropped) window[3.500,5.500] evidence@4.500 area=0.844 centroid=0.821 projected=31.571 | B:unlit window[34.000,36.000] evidence@— area=0.000 centroid=— projected=— |
| 8 | cropped | A | 31.056 | — | A:lit(cropped) window[4.000,6.000] evidence@5.000 area=1.500 centroid=1.056 projected=31.056 | B:unlit window[33.500,35.500] evidence@— area=0.000 centroid=— projected=— |
| 9 | cropped | A | 30.579 | — | A:lit(cropped) window[4.500,6.500] evidence@5.500 area=2.250 centroid=1.329 projected=30.579 | B:unlit window[33.000,35.000] evidence@— area=0.000 centroid=— projected=— |
| 10 | cropped | A | 30.169 | — | A:lit(cropped) window[5.000,7.000] evidence@6.000 area=2.958 centroid=1.669 projected=30.169 | B:unlit window[32.500,34.500] evidence@— area=0.000 centroid=— projected=— |
| 11 | cropped | A | 29.856 | — | A:lit(cropped) window[5.500,7.500] evidence@6.500 area=3.490 centroid=2.106 projected=29.856 | B:unlit window[32.000,34.000] evidence@— area=0.000 centroid=— projected=— |
| 12 | cropped | A | 29.630 | — | A:lit(cropped) window[6.000,8.000] evidence@7.000 area=3.833 centroid=2.630 projected=29.630 | B:unlit window[31.500,33.500] evidence@— area=0.000 centroid=— projected=— |
| 13 | cropped | A | 29.510 | — | A:lit(cropped) window[6.500,8.500] evidence@7.500 area=3.990 centroid=3.260 projected=29.510 | B:unlit window[31.000,33.000] evidence@— area=0.000 centroid=— projected=— |
| 14 | single-lit | A | 29.500 | — | A:lit window[7.000,9.000] evidence@8.000 area=4.000 centroid=4.000 projected=29.500 | B:unlit window[30.500,32.500] evidence@— area=0.000 centroid=— projected=— |
| 15 | single-lit | A | 29.500 | — | A:lit window[7.500,9.500] evidence@8.500 area=4.000 centroid=4.750 projected=29.500 | B:unlit window[30.000,32.000] evidence@— area=0.000 centroid=— projected=— |
| 16 | cropped | A+B | 29.500 | — | A:lit window[8.000,10.000] evidence@9.000 area=4.000 centroid=5.500 projected=29.500 | B:lit(truncated) window[29.500,31.500] evidence@29.750 area=1.000 centroid=36.625 projected=29.500 |
| 17 | cropped | A+B | 29.500 | — | A:lit window[8.500,10.500] evidence@9.500 area=4.000 centroid=6.250 projected=29.500 | B:lit(truncated) window[29.000,31.000] evidence@29.500 area=2.000 centroid=36.250 projected=29.500 |
| 18 | cropped | A+B | 29.500 | — | A:lit window[9.000,11.000] evidence@10.000 area=4.000 centroid=7.000 projected=29.500 | B:lit(truncated) window[28.500,30.500] evidence@29.250 area=3.000 centroid=35.875 projected=29.500 |
| 19 | confirmed | A+B | 29.500 | 0.000 | A:lit window[9.500,11.500] evidence@10.500 area=4.000 centroid=7.750 projected=29.500 | B:lit window[28.000,30.000] evidence@29.000 area=4.000 centroid=35.500 projected=29.500 |
| 20 | confirmed | A+B | 29.500 | 0.000 | A:lit window[10.000,12.000] evidence@11.000 area=4.000 centroid=8.500 projected=29.500 | B:lit window[27.500,29.500] evidence@28.500 area=4.000 centroid=34.750 projected=29.500 |
| 21 | confirmed | A+B | 29.500 | 0.000 | A:lit window[10.500,12.500] evidence@11.500 area=4.000 centroid=9.250 projected=29.500 | B:lit window[27.000,29.000] evidence@28.000 area=4.000 centroid=34.000 projected=29.500 |
| 22 | confirmed | A+B | 29.500 | 0.000 | A:lit window[11.000,13.000] evidence@12.000 area=4.000 centroid=10.000 projected=29.500 | B:lit window[26.500,28.500] evidence@27.500 area=4.000 centroid=33.250 projected=29.500 |
| 23 | confirmed | A+B | 29.500 | 0.000 | A:lit window[11.500,13.500] evidence@12.500 area=4.000 centroid=10.750 projected=29.500 | B:lit window[26.000,28.000] evidence@27.000 area=4.000 centroid=32.500 projected=29.500 |
| 24 | cropped | A+B | 29.500 | — | A:lit(truncated) window[12.000,14.000] evidence@12.875 area=3.500 centroid=11.313 projected=29.500 | B:lit window[25.500,27.500] evidence@26.500 area=4.000 centroid=31.750 projected=29.500 |
| 25 | cropped | A+B | 29.500 | — | A:lit(truncated) window[12.500,14.500] evidence@13.125 area=2.500 centroid=11.688 projected=29.500 | B:lit window[25.000,27.000] evidence@26.000 area=4.000 centroid=31.000 projected=29.500 |
| 26 | cropped | A+B | 29.500 | — | A:lit(truncated) window[13.000,15.000] evidence@13.375 area=1.500 centroid=12.063 projected=29.500 | B:lit window[24.500,26.500] evidence@25.500 area=4.000 centroid=30.250 projected=29.500 |
| 27 | cropped | A+B | 29.500 | — | A:lit(truncated) window[13.500,15.500] evidence@13.625 area=0.500 centroid=12.438 projected=29.500 | B:lit window[24.000,26.000] evidence@25.000 area=4.000 centroid=29.500 projected=29.500 |
| 28 | cropped | B | 29.500 | — | A:unlit window[14.000,16.000] evidence@— area=0.000 centroid=— projected=— | B:lit(truncated) window[23.500,25.500] evidence@24.750 area=3.000 centroid=29.125 projected=29.500 |
| 29 | cropped | B | 29.500 | — | A:unlit window[14.500,16.500] evidence@— area=0.000 centroid=— projected=— | B:lit(truncated) window[23.000,25.000] evidence@24.500 area=2.000 centroid=28.750 projected=29.500 |
| 30 | cropped | B | 29.500 | — | A:unlit window[15.000,17.000] evidence@— area=0.000 centroid=— projected=— | B:lit(truncated) window[22.500,24.500] evidence@24.250 area=1.000 centroid=28.375 projected=29.500 |
| 31 | unproven | — | — | — | A:unlit window[15.500,17.500] evidence@— area=0.000 centroid=— projected=— | B:unlit window[22.000,24.000] evidence@— area=0.000 centroid=— projected=— |
| 32 | unproven | — | — | — | A:unlit window[16.000,18.000] evidence@— area=0.000 centroid=— projected=— | B:unlit window[21.500,23.500] evidence@— area=0.000 centroid=— projected=— |
| 33 | unproven | — | — | — | A:unlit window[16.500,18.500] evidence@— area=0.000 centroid=— projected=— | B:unlit window[21.000,23.000] evidence@— area=0.000 centroid=— projected=— |
| 34 | unproven | — | — | — | A:unlit window[17.000,19.000] evidence@— area=0.000 centroid=— projected=— | B:unlit window[20.500,22.500] evidence@— area=0.000 centroid=— projected=— |
| 35 | unproven | — | — | — | A:unlit window[17.500,19.500] evidence@— area=0.000 centroid=— projected=— | B:unlit window[20.000,22.000] evidence@— area=0.000 centroid=— projected=— |
| 36 | unproven | — | — | — | A:unlit window[18.000,20.000] evidence@— area=0.000 centroid=— projected=— | B:unlit window[19.500,21.500] evidence@— area=0.000 centroid=— projected=— |
| 37 | unproven | — | — | — | A:unlit window[18.500,20.500] evidence@— area=0.000 centroid=— projected=— | B:unlit window[19.000,21.000] evidence@— area=0.000 centroid=— projected=— |
| 38 | unproven | — | — | — | A:unlit window[19.000,21.000] evidence@— area=0.000 centroid=— projected=— | B:unlit window[18.500,20.500] evidence@— area=0.000 centroid=— projected=— |
| 39 | unproven | — | — | — | A:unlit window[19.500,21.500] evidence@— area=0.000 centroid=— projected=— | B:unlit window[18.000,20.000] evidence@— area=0.000 centroid=— projected=— |
| 40 | unproven | — | — | — | A:unlit window[20.000,22.000] evidence@— area=0.000 centroid=— projected=— | B:unlit window[17.500,19.500] evidence@— area=0.000 centroid=— projected=— |
| 41 | unproven | — | — | — | A:unlit window[20.500,22.500] evidence@— area=0.000 centroid=— projected=— | B:unlit window[17.000,19.000] evidence@— area=0.000 centroid=— projected=— |
| 42 | unproven | — | — | — | A:unlit window[21.000,23.000] evidence@— area=0.000 centroid=— projected=— | B:unlit window[16.500,18.500] evidence@— area=0.000 centroid=— projected=— |
| 43 | unproven | — | — | — | A:unlit window[21.500,23.500] evidence@— area=0.000 centroid=— projected=— | B:unlit window[16.000,18.000] evidence@— area=0.000 centroid=— projected=— |
| 44 | unproven | — | — | — | A:unlit window[22.000,24.000] evidence@— area=0.000 centroid=— projected=— | B:unlit window[15.500,17.500] evidence@— area=0.000 centroid=— projected=— |
| 45 | cropped | A | 29.500 | — | A:lit(truncated) window[22.500,24.500] evidence@24.250 area=1.000 centroid=28.375 projected=29.500 | B:unlit window[15.000,17.000] evidence@— area=0.000 centroid=— projected=— |
| 46 | cropped | A | 29.500 | — | A:lit(truncated) window[23.000,25.000] evidence@24.500 area=2.000 centroid=28.750 projected=29.500 | B:unlit window[14.500,16.500] evidence@— area=0.000 centroid=— projected=— |
| 47 | cropped | A | 29.500 | — | A:lit(truncated) window[23.500,25.500] evidence@24.750 area=3.000 centroid=29.125 projected=29.500 | B:unlit window[14.000,16.000] evidence@— area=0.000 centroid=— projected=— |

## 5. Workbench decision
- Decision: **deliver-partial**
- Widest contiguous evidence run: rows 0–30 (31 rows); minimum useful span 12.
- Short reshoot budget: 6 rows. Advisory best window: rows 31–36 (score 12).
- Window gains:
  - row 31: unproven (score 2)
  - row 32: unproven (score 2)
  - row 33: unproven (score 2)
  - row 34: unproven (score 2)
  - row 35: unproven (score 2)
  - row 36: unproven (score 2)
- Reason: A 31-row evidence run already meets the 12-row span; deliver the partial result first and keep the reshoot window advisory.

## 6. Re-check after changing reference time to t1 = 35 ms

| row | status | lit sources | centroid at t1 px | residual px |
|---|---|---|---|---|
| 0 | dark-single | A | — | — |
| 1 | dark-single | A | — | — |
| 2 | dark-single | A | — | — |
| 3 | dark-single | A | — | — |
| 4 | dark-single | A | — | — |
| 5 | cropped | A | 47.750 | — |
| 6 | cropped | A | 47.111 | — |
| 7 | cropped | A | 46.571 | — |
| 8 | cropped | A | 46.056 | — |
| 9 | cropped | A | 45.579 | — |
| 10 | cropped | A | 45.169 | — |
| 11 | cropped | A | 44.856 | — |
| 12 | cropped | A | 44.630 | — |
| 13 | cropped | A | 44.510 | — |
| 14 | single-lit | A | 44.500 | — |
| 15 | single-lit | A | 44.500 | — |
| 16 | cropped | A+B | 44.500 | — |
| 17 | cropped | A+B | 44.500 | — |
| 18 | cropped | A+B | 44.500 | — |
| 19 | confirmed | A+B | 44.500 | 0.000 |
| 20 | confirmed | A+B | 44.500 | 0.000 |
| 21 | confirmed | A+B | 44.500 | 0.000 |
| 22 | confirmed | A+B | 44.500 | 0.000 |
| 23 | confirmed | A+B | 44.500 | 0.000 |
| 24 | cropped | A+B | 44.500 | — |
| 25 | cropped | A+B | 44.500 | — |
| 26 | cropped | A+B | 44.500 | — |
| 27 | cropped | A+B | 44.500 | — |
| 28 | cropped | B | 44.500 | — |
| 29 | cropped | B | 44.500 | — |
| 30 | cropped | B | 44.500 | — |
| 31 | unproven | — | — | — |
| 32 | unproven | — | — | — |
| 33 | unproven | — | — | — |
| 34 | unproven | — | — | — |
| 35 | unproven | — | — | — |
| 36 | unproven | — | — | — |
| 37 | unproven | — | — | — |
| 38 | unproven | — | — | — |
| 39 | unproven | — | — | — |
| 40 | unproven | — | — | — |
| 41 | unproven | — | — | — |
| 42 | unproven | — | — | — |
| 43 | unproven | — | — | — |
| 44 | unproven | — | — | — |
| 45 | cropped | A | 44.500 | — |
| 46 | cropped | A | 44.500 | — |
| 47 | cropped | A | 44.500 | — |

The readings in sections 2–3 are unchanged; only the projected positions move. Pairwise residuals for
mutually proven rows stay within tolerance regardless of the chosen reference time (see fusion-data.json).

## 7. PNG annotation legend (shutter-study-fusion.png)
- **unproven** — No coverage: lamp was off in both frames, not proven darkness
- **confirmed** — Both frames carry full light evidence and agree at the reference time
- **single** — Only one frame carries light evidence for this row
- **cropped** — Bar left the field: centroid/area are cropped, not full-width
- **truncated** — Lamp filled only part of the exposure: reading is a partial-window average
- **dark** — Lamp on in both frames and bar genuinely absent: a real zero-area measurement
- **darkSingle** — Only one lamp-lit frame saw darkness; the other frame was lamp-off
- **conflict** — Frames cannot be reconciled at the reference time within tolerance

Panels top to bottom: frame A, frame B, reference-time fusion. The 3 px left gutter on each row carries the
status color; blue-tinted sensor rows are unproven and are never filled in as true dark.
