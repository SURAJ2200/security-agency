import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";
import { PORTAL_BY_ROLE } from "@sentricore/shared";
import { useToast } from "@/components/ui/toast";

export function LoginPage({
  audience,
}: {
  audience: "client" | "employee" | "admin";
}) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const { toast } = useToast();

  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-cloud px-4 py-16">
      <Card className="w-full max-w-md">
        <h1 className="font-display text-2xl font-bold capitalize">{audience} login</h1>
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
              else if (portal === "supervisor") navigate("/app/supervisor", { replace: true });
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
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" required />
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" required />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button className="w-full" type="submit">Sign in</Button>
        </form>
        <p className="mt-4 text-xs text-slategray">
          <Link to="/login/client">Client</Link> · <Link to="/login/employee">Employee</Link> · <Link to="/login/admin">Admin</Link>
        </p>
      </Card>
    </div>
  );
}