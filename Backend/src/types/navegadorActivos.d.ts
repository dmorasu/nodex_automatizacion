// Tipos del navegador que usan dos archivos del prototipo de Gestión de Activos copiados tal cual
// (services/activos/inmuebles/lib/datos/excel.ts y formatos.ts). Esas funciones (descargar un
// archivo, leer un Excel con DOMParser) solo corren en la app; en el servidor nunca se llaman.
// Se declaran aquí para no editar las copias, que deben seguir idénticas al prototipo y a la app,
// y para no agregar la librería "dom" a todo el backend.
declare type BlobPart = any

interface NodoXmlActivos {
  textContent: string | null
  getAttribute(nombre: string): string | null
  querySelector(selector: string): NodoXmlActivos | null
  querySelectorAll(selector: string): ListaNodosXmlActivos
}

interface ListaNodosXmlActivos extends ArrayLike<NodoXmlActivos>, Iterable<NodoXmlActivos> {
  forEach(f: (nodo: NodoXmlActivos, i: number) => void): void
}

declare class DOMParser {
  parseFromString(texto: string, tipo: string): NodoXmlActivos
}

declare const document: any
