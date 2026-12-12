import { Globe, User } from "lucide-react";
import { Link } from "react-router-dom";

export function EmployeeWebsiteBar({ name, lang, isMobileApp }: {
  name: string;
  lang: string;
  isMobileApp: boolean;
}) {
  return (
    <div className={`flex items-center justify-between gap-3 border-b border-navy/10 px-3 py-1 text-sm dark:text-white ${isMobileApp ? "" : "lg:hidden"}`}>
      <Link to="/app/employee/profile" className="flex min-w-0 items-center gap-2 py-2">
        <User className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="font-semibold [overflow-wrap:anywhere]">{name}</span>
      </Link>
      <Link to="/" className="flex min-h-11 shrink-0 items-center gap-1.5 font-semibold text-royal dark:text-white">
        <Globe className="h-4 w-4" aria-hidden="true" />
        {lang === "hi" ? "वेबसाइट देखें" : "Visit Website"}
      </Link>
    </div>
  );
}
