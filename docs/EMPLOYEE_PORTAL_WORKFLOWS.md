# SentriCore Simple Employee Portal — Workflows

1. **Daily Attendance**: Employee opens Home -> taps Start Duty (`हाजिरी लगाएं`) -> backend validates active deployment, GPS geofence/accuracy, optional QR token -> records server-authoritative timestamp -> updates Admin & Client Portal. Supports overnight shifts and idempotent offline sync (`needs_review`).
2. **Attendance Problem**: Employee selects date & simple Hindi/English reason -> creates `attendance_corrections` request preserving original attendance.
3. **Leave**: 3-step form (Dates -> Large Reason Buttons -> Submit) -> overlap validation -> Admin/Supervisor approval -> withdraw pending leave.
4. **Salary & Payslips**: Shows only `approved` / `released` / `paid` payroll runs with actual payment status (`paid` vs `pending`).
5. **Tasks, Patrols & Emergency**: Assigned tasks & patrol checkpoints (QR secret never exposed); Emergency Help separates India `112` call from internal SentriCore SOS alert (`delivery_status: queued`).
