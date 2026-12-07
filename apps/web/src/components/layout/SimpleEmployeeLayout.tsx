import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CalendarDays, Clock, HelpCircle, Home, Shield, User, Wallet, WifiOff } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { EMP_STRINGS, speakText, type EmpLang } from "@/lib/employee-i18n";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type SimpleEmployeeCtx = {
  lang: EmpLang;
  setLang: (l: EmpLang) => void;
  audioAssist: boolean;
  setAudioAssist: (v: boolean) => void;
  t: (typeof EMP_STRINGS)["hi"] | (typeof EMP_STRINGS)["en"];
  speak: (text: string) => void;
  homeData: any;
  isLoading: boolean;
  refetchHome: () => void;
  online: boolean;
};

const Ctx = createContext<SimpleEmployeeCtx | null>(null);

export function useSimpleEmployee() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSimpleEmployee must be used within SimpleEmployeeLayout");
  return v;
}

export function SimpleEmployeeLayout() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [lang, setLangState] = useState<EmpLang>(() => {
    const saved = localStorage.getItem("sentricore_emp_lang");
    if (saved === "en" || saved === "hi") return saved;
    return user?.locale === "en" ? "en" : "hi";
  });
  const [audioAssist, setAudioAssistState] = useState(true);
  const [online, setOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const { data: homeData, isLoading, refetch } = useQuery({
    queryKey: ["employee", "home", user?.id],
    queryFn: () => api<any>("/employee/home"),
    enabled: Boolean(user),
    retry: 1,
  });

  useEffect(() => {
    if (homeData?.locale === "en" || homeData?.locale === "hi") {
      setLangState(homeData.locale);
      localStorage.setItem("sentricore_emp_lang", homeData.locale);
    }
    if (typeof homeData?.audioAssist === "boolean") {
      setAudioAssistState(homeData.audioAssist);
    }
  }, [homeData?.locale, homeData?.audioAssist]);

  const prefMut = useMutation({
    mutationFn: (payload: { locale?: EmpLang; audioAssist?: boolean }) =>
      api("/employee/preferences", { method: "PATCH", body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["employee", "home"] }),
  });

  function setLang(l: EmpLang) {
    setLangState(l);
    localStorage.setItem("sentricore_emp_lang", l);
    prefMut.mutate({ locale: l });
  }

  function setAudioAssist(v: boolean) {
    setAudioAssistState(v);
    prefMut.mutate({ audioAssist: v });
  }

  const t = EMP_STRINGS[lang];
  const speak = (text: string) => speakText(text, lang, audioAssist);

  const bottomNav = [
    { to: "/app/employee", label: t.home, icon: Home, end: true },
    { to: "/app/employee/attendance", label: t.attendance, icon: Clock },
    { to: "/app/employee/duty", label: t.duty, icon: CalendarDays },
    { to: "/app/employee/salary", label: t.salary, icon: Wallet },
    { to: "/app/employee/help", label: t.help, icon: HelpCircle },
  ];

  return (
    <Ctx.Provider
      value={{
        lang,
        setLang,
        audioAssist,
        setAudioAssist,
        t,
        speak,
        homeData,
        isLoading,
        refetchHome: () => void refetch(),
        online,
      }}
    >
      <div className="mx-auto flex min-h-screen max-w-md flex-col bg-cloud pb-24 text-navy shadow-sm">
        {/* Top Mobile Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-navy/10 bg-white px-4 py-3">
          <Link to="/app/employee" className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy text-white">
              <Shield className="h-5 w-5" />
            </div>
            <span className="text-base font-bold text-navy">{t.appTitle}</span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang(lang === "hi" ? "en" : "hi")}
              className="min-h-[40px] rounded-full border border-navy/20 bg-cloud px-3 text-xs font-bold text-navy"
            >
              {lang === "hi" ? "EN" : "हिंदी"}
            </button>
            <Link
              to="/app/employee/messages"
              aria-label={t.messages}
              className="relative flex h-11 w-11 items-center justify-center rounded-full bg-cloud text-navy"
            >
              <Bell className="h-5 w-5" />
              {(homeData?.unreadCount || 0) > 0 && (
                <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                  {homeData.unreadCount}
                </span>
              )}
            </Link>
            <Link
              to="/app/employee/profile"
              aria-label={t.profile}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-royal text-white"
            >
              <User className="h-5 w-5" />
            </Link>
          </div>
        </header>

        {!online && (
          <div className="flex items-center gap-2 bg-amber-100 px-4 py-2 text-sm font-semibold text-amber-900">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>{t.noInternet}</span>
          </div>
        )}

        <main className="flex-1 p-4">
          <Outlet />
        </main>

        {/* Fixed 5-item Bottom Navigation (>= 48px touch targets) */}
        <nav className="fixed bottom-0 left-1/2 z-40 flex w-full max-w-md -translate-x-1/2 border-t border-navy/15 bg-white">
          {bottomNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[11px] font-semibold ${
                    isActive ? "text-royal" : "text-slate"
                  }`
                }
              >
                <Icon className="h-5 w-5" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    </Ctx.Provider>
  );
}
