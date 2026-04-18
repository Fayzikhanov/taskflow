import { useState, useEffect, useCallback } from "react";
import { t as translate, setLang, getLang, type Lang } from "./index";

// Simple global state for language changes
let listeners: Array<() => void> = [];
function notifyAll() { listeners.forEach(fn => fn()); }

export function useI18n() {
  const [, forceUpdate] = useState(0);
  
  useEffect(() => {
    const listener = () => forceUpdate(n => n + 1);
    listeners.push(listener);
    return () => { listeners = listeners.filter(l => l !== listener); };
  }, []);

  const changeLang = useCallback((lang: Lang) => {
    setLang(lang);
    notifyAll();
  }, []);

  return { t: translate, lang: getLang(), changeLang };
}
