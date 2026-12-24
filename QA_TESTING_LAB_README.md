# QA Testing Lab — Simple Step-by-Step Guide

> **Local DB Only (`sentricore_perf_test`) • Super Admin Only • Zero Production Impact**

Open URL: `http://localhost:5173/app/admin/settings/qa-lab`  
*(Sidebar: **Administration → QA Testing Lab**)*

---

## Step-by-Step Testing Flow

1. **Pehle Client & Dates Select Karein**
   - Top bar se **Client**, **Site**, **Shift** aur **From Date / To Date** (ya `1 Day` / `7 Days` / `15 Days` / `1 Month`) chunein.
   - Database mein jo shifts pehle se assigned hain, woh **Attendance Matrix** mein aa jayengi.

2. **Matrix mein Scenario Set Karein**
   - Kisi bhi employee ke date cell par **click karein**.
   - Neeche **Edit Attendance Scenario** box khulega — wahan scenario chunein (jaise `Present`, `Late Check-in`, `Early Check-out`, `Late + Early`, `Overtime`, `Absent`, `Missing Check-out`, `Holiday`, `Leave`, `Invalid QR`, `Guard Replacement`, etc.).
   - Chahein to custom time, late/early/OT minutes, break override, ya ₹ bonus daal dein.

3. **Run Execute Karein**
   - **Fast tarika**: Right side mein **`Run Complete QA Flow`** dabayein — Step 1 se 13 tak sab apne aap chal jayega.
   - **Step-by-step tarika**: **`+ Generate Attendance`** dabayein, phir right side ke steps ek-ek karke click karein.

4. **Result Check Karein (`Test Results` Tab)**
   - Har guard ka Actual Check-in/Check-out, Working Minutes, Late/Short/OT, Net Salary, aur `PASS / FAIL / BLOCKED` result dekhein.
   - **Cross-Portal Shortcuts** se real Admin, Supervisor, Employee, aur Client pages par data verify karein.

5. **Clean Reset Karein (Naya Test Chalane Se Pehle)**
   - **`Reset Current`** ya **`Reset & Start New Test`** dabayein.
   - Is run ka banaya hua saara attendance, timesheet, payroll aur payment data clean ho jayega, aur original shifts/guards safe rahenge.

---

## Har Button Kya Karta Hai

### Top & Filter Buttons
- **`1 Day` / `7 Days` / `15 Days` / `1 Month`** — Date range jaldi set karta hai.
- **`Run All Scenarios (Auto-Reset)`** — Saare major scenario batches ek-ek karke chalata hai aur beech-beech mein DB clean reset kar deta hai.

### Attendance Matrix Buttons (`Attendance Simulator` Tab)
- **`Mark All Present`** — Matrix ki saari shifts ko `Present (On-time)` set karta hai.
- **`Mark Selected Present`** — Sirf checkbox se selected guards/dates ko `Present` karta hai.
- **`Mark Selected Absent`** — Selected guards/dates ko `Full Absence` karta hai.
- **`Apply to Selected`** — Dropdown mein chuna hua scenario selected cells par lagata hai.
- **`Clear Selected`** — Selected cells ko wapas normal `Present` par reset karta hai.
- **`Save Scenario`** — Matrix setup ko template ke roop mein save karta hai (`QA History` se baad mein load karne ke liye).
- **`+ Generate Attendance`** — Matrix ke hisaab se real backend attendance, leave, holiday, aur overtime records banata hai.

### Workflow Execution Rail & `Workflow Execution` Tab Buttons
- **Steps `1` to `13`** — Kisi bhi single step ko chalata hai:
  1. `Generate Attendance` — Punches aur scenario events banata hai.
  2. `Verify Attendance` — Complete punches approve karta hai; incomplete/flagged rules check karta hai.
  3. `Run Morning Cron (09:30 IST)` — Morning automation job chalata hai.
  4. `Run Night Cron (23:30 IST)` — Night automation job chalata hai.
  5. `Recalculate Daily Timesheets` — Daily working/late/short/OT minutes calculate karta hai.
  6. `Monthly Attendance Summary` — Poore mahine ka summary banata hai.
  7. `Check Payroll Readiness` — Check karta hai koi pending exception ya blocker to nahi hai.
  8. `Finalize Attendance` — Month lock karta hai payroll ke liye.
  9. `Generate Draft Payroll` — Salary, EPF, ESI, OT aur adjustment calculate karta hai.
  10. `Review Payroll` — Payroll ko review stage (`pending_approval`) par bhejta hai.
  11. `Approve Payroll` — Payroll approve karke payslips release karta hai.
  12. `Simulate Salary Disbursement` — Fake/synthetic payout (`paid`) mark karta hai (real paisa nahi kat-ta).
  13. `Generate Payslips` — Final payslips aur Net Salary impact verify karta hai.
- **`Run Complete QA Flow`** — Steps 1 se 13 tak poora flow ek click mein chalata hai.
- **`Partial Pay (50%)`** — Sirf 50% salary disbursement simulate karta hai (`partially_paid` check karne ke liye).
- **`Reject Payroll`** — Generated payroll ko reason ke saath reject karta hai.
- **Virtual Clock (`Move to Next Day`, `Week-End`, `Month-End`, `Advance Past Shift End`)** — Sirf QA run ka simulated time aage badhata hai.
- **`Run Morning Cron` / `Run Night Cron`** — Selected virtual time par cron execute karta hai.
- **Approval Tester (`Approve Selected`, `Reject Selected`, `Auto-Verify Eligible`)** — Supervisor/Admin approval rules, missing remarks, aur incomplete punch blocks test karta hai.

### Results, Preflight & Reset Buttons
- **`Re-check` / `Inspect Blockers` (QA Preflight Check)** — Run chalane se pehle batata hai kaunsi pending verification, exception, ya missing salary structure kis guard aur date par hai (`QA` run vs `Manual`).
- **`Prepare Test Data`** — Jin test guards/supervisors ki salary structure missing hai unke liye editable Basic / HRA / OT rules se baseline salary structure banata hai.
- **`Safe Cleanup Preview` / `Confirm Safe Cleanup`** — Purane test attendance/timesheet/payroll artifacts ka preview dikhata hai aur confirm karne par sirf cleanup karta hai (master data, shifts aur production safe rehte hain).
- **`CSV Report` / `JSON Report`** — Expected vs Actual QA report file download karta hai.
- **`Reset Preview`** — Reset karne se pehle dikhata hai kitni rows delete aur kitni shifts restore hongi.
- **`Reset Current` / `Reset Run`** — Current/selected run ka generated attendance, timesheet aur payroll delete karke shifts wapas original state mein laata hai, DB cleanup verify karta hai, aur run ko **Active Runs** se **Archived Runs** mein bhej deta hai.
- **`Remove Run`** — Agar run active ho to pehle uske saare generated operational records reset/verify karta hai, uske baad QA history se remove karta hai.
- **`Reset All Active Runs`** — Saare un-reset Active Runs ko ek saath safely reset aur archive karta hai.
- **`Clear All History`** — Explicit confirmation ke baad saare active runs ko verify-reset karke QA run history clear karta hai (master data, shifts, salary structures aur production safe rehte hain).
- **`Reset & Start New Test`** — Current run reset karke turant ek naya fresh QA run start karta hai.
- **`Open Report`** (`QA History`) — Purane run ka result kholta hai.
- **`Repeat Same Test`** (`QA History`) — Purane run ka exact setup copy karke naya run banata hai.
- **`Compare Runs`** (`QA History`) — Do runs (`Run A` vs `Run B`) ke minutes aur salary ka farq dikhata hai.
- **`Load into Matrix`** (`QA History`) — Saved scenario template ko matrix mein load karta hai.
