import type { Metadata } from "next"
import { Manrope } from "next/font/google"
import Notificaciones from "@/components/ui/Notificaciones"
import "./globals.css"

const manrope = Manrope({ subsets: ["latin"] })

export const metadata: Metadata = {
  title: "Nodex Gestión de Activos",
  description: "Procesos de Gestión de Activos por línea de negocio"
}

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es">
      <body className={manrope.className}>
        {children}
        <Notificaciones />
      </body>
    </html>
  )
}
