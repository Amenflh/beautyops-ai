import { Suspense } from "react";
import { LangSwitch } from "@/components/layout/lang-switch";
import { ThemeSwitch } from "@/components/layout/theme-switch";
import { Film } from "./film";
import { LoginForm } from "./login-form";
import { LoginScene } from "./login-scene";

export default function LoginPage() {
  return (
    <Film>
      <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <LoginScene />
        <div className="relative flex items-center justify-center px-6 py-20"><div className="absolute top-5 right-5 flex items-center gap-2 rounded-xl border border-line bg-surface p-1.5"><LangSwitch /><ThemeSwitch /></div><Suspense><LoginForm /></Suspense></div>
      </main>
    </Film>
  );
}
