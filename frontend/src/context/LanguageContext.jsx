import { useCallback, useEffect, useMemo, useState } from "react";
import translations from "../translations/translations"; 
import { LanguageContext } from "./language-context";

const STORAGE_KEY = "hantiraad-language";

const getInitialLanguage = () => {
  try {
    const savedLanguage = localStorage.getItem(STORAGE_KEY);

    return savedLanguage === "en" || savedLanguage === "so"
      ? savedLanguage
      : "so";
  } catch {
    return "so";
  }
};

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(getInitialLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((newLanguage) => {
    if (newLanguage !== "so" && newLanguage !== "en") return;

    setLanguageState(newLanguage);

    try {
      localStorage.setItem(STORAGE_KEY, newLanguage);
    } catch (error) {
      console.error("Could not save language preference:", error);
    }
  }, []);

  const t = useCallback(
    (key) => {
      const value = key
        .split(".")
        .reduce((current, part) => current?.[part], translations[language]);

      return typeof value === "string" ? value : key;
    },
    [language],
  );

  const contextValue = useMemo(
    () => ({ language, setLanguage, t }),
    [language, setLanguage, t],
  );

  return (
    <LanguageContext.Provider value={contextValue}>
      {children}
    </LanguageContext.Provider>
  );
}
