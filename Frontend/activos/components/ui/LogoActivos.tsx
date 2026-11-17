import Image from "next/image"

// Logo de Nodex Gestión de Activos: el de Nodex Gastos llevado al turquesa, con el edificio en lugar
// de la billetera (public/nodexactivos.png, fondo blanco)
export default function LogoActivos({ grande = false }: { grande?: boolean }) {
  return (
    <Image
      src="/nodexactivos.png"
      alt="Logo Nodex Gestión de Activos"
      width={grande ? 400 : 160}
      height={grande ? 146 : 58}
      className={grande ? "w-[400px] h-auto object-contain" : "w-[130px] h-auto object-contain"}
      priority
    />
  )
}
