import { PORTAL_BY_ROLE } from "@sentricore/shared";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { EMP_STRINGS, type EmpLang } from "@/lib/employee-i18n";
import { cn } from "@/lib/utils";

export function LoginPage({
  audience,
}: {
  audience: "client" | "employee" | "admin" | "supervisor";
}) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [empLang, setEmpLangState] = useState<EmpLang>(() =>
    localStorage.getItem("sentricore_emp_lang") === "en" ? "en" : "hi",
  );
  const { toast } = useToast();
  const isEmployee = audience === "employee";
  const isSupervisor = audience === "supervisor";
  const isHindiSupported = isEmployee || isSupervisor;
  const empT = EMP_STRINGS[empLang];

  function selectEmpLang(next: EmpLang) {
    setEmpLangState(next);
    localStorage.setItem("sentricore_emp_lang", next);
    localStorage.setItem("sc_sup_lang", next);
  }

  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-cloud px-4 py-16">
      <Card className="w-full max-w-md">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold capitalize">
              {isEmployee
                ? empT.employeeLoginTitle
                : isSupervisor
                  ? empLang === "hi"
                    ? "सुपरवाइज़र पोर्टल लॉगिन"
                    : "Supervisor Portal Login"
                  : `${audience} login`}
            </h1>
            {isEmployee && <p className="mt-1 text-xs text-slategray">{empT.employeeLoginSubtitle}</p>}
            {isSupervisor && (
              <p className="mt-1 text-xs text-slategray">
                {empLang === "hi"
                  ? "आवंटित साइट संचालन, हाजिरी और रिपोर्ट के लिए लॉगिन करें।"
                  : "Sign in to manage assigned sites, workforce attendance and field reports."}
              </p>
            )}
          </div>
          {isHindiSupported && (
            <div
              role="group"
              aria-label="Language"
              className="inline-flex shrink-0 overflow-hidden rounded-lg border border-navy/15"
            >
              <button
                type="button"
                aria-pressed={empLang === "hi"}
                onClick={() => selectEmpLang("hi")}
                className={cn(
                  "px-2.5 py-1 text-xs font-semibold transition-colors",
                  empLang === "hi" ? "bg-royal text-white" : "hover:bg-cloud",
                )}
              >
                हिंदी
              </button>
              <button
                type="button"
                aria-pressed={empLang === "en"}
                onClick={() => selectEmpLang("en")}
                className={cn(
                  "px-2.5 py-1 text-xs font-semibold transition-colors",
                  empLang === "en" ? "bg-royal text-white" : "hover:bg-cloud",
                )}
              >
                EN
              </button>
            </div>
          )}
        </div>
        {redirectTo === "/request-deployment" && (
          <p className="mt-2 text-sm text-royal">Sign in to submit a security deployment request.</p>
        )}
        <form
          className="mt-6 space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            try {
              const user = await login(email, password);
              if (isEmployee) {
                await api("/employee/preferences", {
                  method: "PATCH",
                  json: { locale: empLang },
                }).catch(() => {});
              } else if (isSupervisor) {
                await api("/supervisor/preferences", {
                  method: "PATCH",
                  json: { locale: empLang },
                }).catch(() => {});
              }
              toast({ title: "Logged in successfully", type: "success" });
              const portal = PORTAL_BY_ROLE[user.role];
              const targetPortalPrefix =
                portal === "admin"
                  ? "/app/admin"
                  : portal === "client"
                    ? "/app/client"
                    : portal === "supervisor"
                      ? "/app/supervisor"
                      : "/app/employee";

              if (
                redirectTo &&
                (redirectTo === "/request-deployment" || redirectTo.startsWith(targetPortalPrefix))
              ) {
                navigate(redirectTo, { replace: true });
                return;
              }
              if (portal === "admin") navigate("/app/admin/dashboard", { replace: true });
              else if (portal === "client") navigate("/app/client", { replace: true });
              else if (portal === "supervisor") navigate("/app/supervisor/dashboard", { replace: true });
              else navigate("/app/employee", { replace: true });
            } catch (err) {
              const status = (err as { status?: number })?.status;
              const msg =
                status && status >= 500
                  ? "Server unavailable (check that the API server is running on port 8787)."
                  : err instanceof Error && err.message && err.message !== "Request failed"
                    ? err.message
                    : "Invalid credentials";
              toast({ title: msg, type: "error" });
              setError(msg);
            }
          }}
        >
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={isEmployee ? empT.workEmailOrPhone : "Email"}
            required
          />
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={isEmployee ? empT.passwordLabel : "Password"}
            required
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button className="w-full" type="submit">
            {isEmployee ? empT.signInBtn : "Sign in"}
          </Button>
        </form>
        <p className="mt-4 text-xs text-slategray">
          <Link to="/login/client">Client</Link> · <Link to="/login/employee">Employee</Link> ·{" "}
          <Link to="/login/supervisor">Supervisor</Link> · <Link to="/login/admin">Admin</Link>
        </p>
      </Card>
    </div>
  );
}