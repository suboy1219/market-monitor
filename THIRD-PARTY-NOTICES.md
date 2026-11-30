# Third-party notices

## Public cryptocurrency data

Bitcoin aggregate USD snapshots may be obtained from the free CoinLore API: https://www.coinlore.com/cryptocurrency-data-api. Its `info.time` is the source snapshot generation time.

BTC/USD daily OHLC history also uses CoinLore's `/api/coin/ohlcv/?coin=90` endpoint. Only completed UTC daily records are shown; timestamps come from the source rows.

Daily USDT/CNY and USDC/CNY reference rates may be obtained from the free Currency API by Fawaz Ahmed: https://github.com/fawazahmed0/exchange-api (CC0-1.0). These rates are daily references with a source date, not real-time quotes or executable OTC prices. The app requests each stablecoin's own CNY field and displays the source, date, and daily cadence when this fallback is used. Official distribution mirrors are Cloudflare Pages and jsDelivr.

History requests use the same provider's date-specific archives and validate the returned source date. Missing dates are not interpolated or replaced by USD/CNY.

CoinGecko remains an optional cryptocurrency quote source when reachable. No API keys, trading endpoints, or private account data are used by these adapters.

## Public daily market history

Cboe's public daily CSVs provide VIX spot index closes and TYX 30-year Treasury yield history: https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv and https://cdn.cboe.com/api/global/us_indices/daily_prices/TYX_History.csv. TYX CSV levels are divided by ten to express yield in percent. Daily records retain source dates; these sources are not bond futures prices.

Tencent public raw day bars provide the supported equity catalog and US/HK cash indices. Sina public daily feeds provide NQ, GC and CL continuous futures, the dollar index, and HKD/offshore CNH. Futures are not substituted for cash indices. Equity bars must be unadjusted `day` records; adjusted records are rejected. CNN and Alternative.me sentiment series retain their separate identities and use point changes.

## React Native template

The Android native project was adapted from `@react-native-community/template` version 0.83.6. The template license follows. The Gradle wrapper scripts are copyright Meta Platforms, Inc. and affiliates and distributed under the MIT license as well. This notice does not assign a license to the rest of this project's source code.

MIT License

Copyright (c) 2018 react-native-community

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
