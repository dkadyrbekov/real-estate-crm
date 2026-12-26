import { setLang } from "@/app/actions";
import { getDict, type Lang } from "@/i18n";

export function LangSwitch({ lang }: { lang: Lang }) {
  return (
    <form action={setLang} aria-label={getDict(lang).lang}>
      <div className="seg">
        <button name="lang" value="ru" lang="ru" aria-pressed={lang === "ru"}>Русский</button>
        <button name="lang" value="kk" lang="kk" aria-pressed={lang === "kk"}>Қазақша</button>
      </div>
    </form>
  );
}
