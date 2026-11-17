import LogoActivos from "@/components/ui/LogoActivos"

export default function AuthLayout({
  children
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-2 bg-slate-50">

      {/* PANEL IZQUIERDO */}
      <div className="relative hidden lg:flex min-h-screen overflow-hidden bg-gradient-to-br from-orange-400 via-rose-500 to-rose-800">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-40 left-1/3 w-[450px] h-[450px] rounded-full bg-orange-200/20 blur-3xl" />

        <div className="relative z-10 w-full flex flex-col items-center justify-center px-12">
          {/* El logo tiene fondo blanco: va en una tarjeta blanca sobre el degradado */}
          <div className="mb-10 p-8 rounded-2xl bg-white shadow-2xl ring-1 ring-white/40">
            <LogoActivos grande />
          </div>
        </div>
      </div>

      {/* PANEL DERECHO */}
      <div className="min-h-screen flex items-center justify-center px-5 py-10 sm:px-8 lg:px-12">
        <div className="w-full max-w-md">

          <div className="flex justify-center mb-10 lg:hidden">
            <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-sm">
              <LogoActivos />
            </div>
          </div>

          {children}

          <p className="mt-10 text-center text-[10px] text-slate-400">
            Nodex · Gestión de Activos
          </p>
        </div>
      </div>

    </div>
  )
}
