import { Globe } from "lucide-react";
import { useLanguage } from "../context/useLanguage";

export default function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5">
      <Globe className="h-4 w-4 text-emerald-700" />

      <select
        aria-label={language === "en" ? "Select language" : "Dooro luqadda"}
        value={language}
        onChange={(event) => setLanguage(event.target.value)}
        className="cursor-pointer bg-transparent text-sm font-semibold text-slate-700 outline-none"
      >
        <option value="so">SO</option>
        <option value="en">EN</option>
      </select>
    </div>
  );
}
