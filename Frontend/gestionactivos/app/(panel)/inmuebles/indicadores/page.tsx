'use client';
import { MisIndicadores } from '@/components/inmuebles/mis-indicadores';
import { Encabezado } from '@/components/inmuebles/shell';
import { useDatos } from '@/components/inmuebles/store';

/** Mis indicadores: cada persona (también la coordinadora en su trabajo) ve solo los suyos. Los generales están en «Control general». */
export default function Indicadores() {
  const { usuario } = useDatos();
  if (!usuario) return null;
  return (
    <>
      <Encabezado titulo="Mis indicadores" />
      <MisIndicadores u={usuario} />
    </>
  );
}
