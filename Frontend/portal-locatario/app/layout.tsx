import type { Metadata } from "next"
import { Manrope } from "next/font/google"
import "./globals.css"
import { CLAVE_INTRO } from "@/src/lib/intro"

const manrope = Manrope({ subsets: ["latin"] })

export const metadata: Metadata = {
  title: "Consulta tu trámite · Portal Inmuebles",
  description: "Portal de seguimiento de los procesos de inmuebles de Gómez Pineda Abogados",
  robots: { index: false, follow: false }
}

// Antes de pintar: si la animación de entrada ya se vio en esta sesión (o el sistema pide menos
// movimiento) se marca para que no salga; si no, para que el ingreso espere a que termine
const MARCAR_INTRO = `try{var h=document.documentElement;if(sessionStorage.getItem("${CLAVE_INTRO}")||matchMedia("(prefers-reduced-motion: reduce)").matches){h.dataset.introVista="1"}else{h.dataset.intro="si"}}catch(e){document.documentElement.dataset.introVista="1"}`

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: MARCAR_INTRO }} /></head>
      <body className={manrope.className}>{children}</body>
    </html>
  )
}
