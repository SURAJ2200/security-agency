export type EmpLang = "hi" | "en";

export const EMP_STRINGS = {
  hi: {
    appTitle: "सेंट्रीकोर सुरक्षा",
    home: "होम",
    attendance: "हाजिरी",
    duty: "मेरी ड्यूटी",
    salary: "मेरी सैलरी",
    help: "मदद",
    leave: "छुट्टी लें",
    idCard: "मेरा आईडी कार्ड",
    tasks: "गश्त और काम",
    messages: "सूचनाएं",
    profile: "मेरी जानकारी",
    startDuty: "हाजिरी लगाएं",
    endDuty: "ड्यूटी खत्म करें",
    dutyCompleted: "आज की ड्यूटी पूरी",
    underReview: "हाजिरी की जांच हो रही है",
    noDutyToday: "आज ड्यूटी नहीं है",
    leaveApproved: "छुट्टी मंजूर है",
    dutyLocation: "ड्यूटी की जगह",
    supervisor: "सुपरवाइजर",
    callSupervisor: "सुपरवाइजर को कॉल करें",
    openMap: "रास्ता देखें (Map)",
    attendanceProblem: "हाजिरी में गलती",
    myComplaint: "मेरी शिकायत",
    emergencyHelp: "इमरजेंसी मदद",
    call112: "112 पर कॉल करें (पुलिस/एम्बुलेंस)",
    patrol: "गश्त",
    loading: "जानकारी आ रही है...",
    noInternet: "इंटरनेट नहीं चल रहा है।",
    retry: "फिर कोशिश करें",
    syncNow: "अभी सिंक करें",
    successSaved: "आपका काम हो गया है।",
    attendanceSuccess: "आपकी हाजिरी दर्ज हो गई है।",
    salaryPaid: "सैलरी मिल गई",
    salaryPending: "सैलरी बाकी है",
    withdraw: "रद्द करें",
    submit: "भेजें",
    logout: "लॉगआउट",
    listen: "सुनें",
  },
  en: {
    appTitle: "SentriCore Security",
    home: "Home",
    attendance: "Attendance",
    duty: "My Duty",
    salary: "My Salary",
    help: "Help",
    leave: "Request Leave",
    idCard: "My ID Card",
    tasks: "Patrol & Tasks",
    messages: "Messages",
    profile: "My Details",
    startDuty: "Start Duty",
    endDuty: "End Duty",
    dutyCompleted: "Duty Completed",
    underReview: "Attendance Under Review",
    noDutyToday: "No Duty Today",
    leaveApproved: "Leave Approved",
    dutyLocation: "Duty Location",
    supervisor: "Supervisor",
    callSupervisor: "Call Supervisor",
    openMap: "Open Map",
    attendanceProblem: "Attendance Problem",
    myComplaint: "My Complaint",
    emergencyHelp: "Emergency Help",
    call112: "Call 112 (Emergency Services)",
    patrol: "Patrol",
    loading: "Loading information...",
    noInternet: "Internet is not connected.",
    retry: "Try Again",
    syncNow: "Sync Now",
    successSaved: "Completed successfully.",
    attendanceSuccess: "Your attendance has been recorded.",
    salaryPaid: "Salary Paid",
    salaryPending: "Payment Pending",
    withdraw: "Withdraw",
    submit: "Submit",
    logout: "Logout",
    listen: "Listen",
  },
} as const;

export function speakText(text: string, lang: EmpLang, enabled = true) {
  if (!enabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === "hi" ? "hi-IN" : "en-IN";
    utter.rate = 0.95;
    window.speechSynthesis.speak(utter);
  } catch {
    // Graceful fallback: readable text is always visible
  }
}
