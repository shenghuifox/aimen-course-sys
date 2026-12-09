# aimen-course-sys
隘門國小課務管理系統

## 2026-12-09 維護紀錄

- 修正課務紀錄儲存的資料相容性，維持原有教務組長、教導主任與教師權限。
- 改善儲存錯誤提示，驗證代辦課務、編修、通知及核銷流程。
- 本次修正於 Supabase 正式服務；網站介面及既有校務資料不變。


## 2.7.0 — Pilot readiness (2026-12-09)

- Single-flight login refresh, safe session expiry and network error handling.
- Consistent personal and office handoff filters (including daily substitutes); preserve expanded records and improve mobile navigation.
- Load voucher templates on demand; keep approved layouts and payroll rules unchanged.
- Edge course-api retries one confirmed serialization rollback for independent course changes, while rejecting stale record versions.
- Verified with synthetic data: 46 automated tests, three browser smoke suites and embedded Kai-font A4 voucher checks. Production records and role permissions were not broadened.

## 2.8.0 — 差勤特殊註記（2026-12-09）

- 新增一般鐘點費代調課、計畫支應鐘點費、日薪代課三種註記。計畫支應僅適用本次代課授課節次，不修改原始課表、調課或級務。
- 已建置計畫依有效費率核算；其他手動計畫可先登錄，待教務整單或逐節對應後才能核銷。
- 保留已鎖定紀錄、原始課務分類、日薪排他計算及既有 16 欄資料格式；課務明細單同步顯示特殊註記。


## 2.9.0 — 計畫兼課與印領清冊（2026-12-10）

- 指定非預設計畫的課表節次依授課日期試算兼課，與同計畫代課分流；調課依實際日期計算，防止同一原節次重複核銷。
- 計畫課務明細提供實際授課教師、類型、核銷狀態及金額，並輸出印領清冊預覽。正式兼課核銷須逐節核對及確認，已鎖定的課務不得直接改動。
- 50 項隔離自動化測試與計畫明細／印領清冊瀏覽器流程通過。未改動正式資料。
