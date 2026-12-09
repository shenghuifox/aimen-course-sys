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
