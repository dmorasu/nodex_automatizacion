import type { Metadata } from "next"
import { Manrope } from "next/font/google"
import "./globals.css"

const manrope = Manrope({ subsets: ["latin"] })

export const metadata: Metadata = {
  title: "Consulta tu trámite · Finalización Leasing Inmuebles",
  description: "Portal de seguimiento de trámites de Finalización Leasing Inmuebles",
  robots: { index: false, follow: false }
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body className={manrope.className}>{children}</body>
    </html>
  )
}
