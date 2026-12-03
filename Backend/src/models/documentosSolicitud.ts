import {
  Table,
  Column,
  Model,
  DataType,
  ForeignKey,
  BelongsTo,
} from "sequelize-typescript";

import SolicitudTramites from "./solicitudTramites";
import Usuarios from "./usuarios";
import Tramitador from "./tramitador";

@Table({
  tableName: "DocumentosSolicitud",
})
class DocumentoSolicitud extends Model {

  @ForeignKey(() => SolicitudTramites)
  @Column({
    type: DataType.INTEGER,
    allowNull: false,
  })
  declare solicitudTramiteId: number;

  @BelongsTo(() => SolicitudTramites)
  declare solicitudTramite: SolicitudTramites;


  // Quién lo subió: un usuario de Nodex Trámites o un tramitador desde su app (uno de los dos)
  @ForeignKey(() => Usuarios)
  @Column({
    type: DataType.INTEGER,
    allowNull: true,
  })
  declare usuarioId: number | null;

  @BelongsTo(() => Usuarios)
  declare usuario: Usuarios;

  @ForeignKey(() => Tramitador)
  @Column({
    type: DataType.INTEGER,
    allowNull: true,
  })
  declare tramitadorId: number | null;

  @BelongsTo(() => Tramitador)
  declare tramitador: Tramitador;

  // Clase de documento que indica el tramitador al subirlo: SOPORTE, FACTURA u OTRO
  // (los subidos desde Nodex Trámites no lo llevan)
  @Column({
    type: DataType.STRING(30),
    allowNull: true,
  })
  declare tipoDocumento: string | null;

  // Comentario del tramitador al subir una factura desde la app (ej: si pagó con tarjeta o un
  // tercero). Viaja al soporte que revisa Legalización, aunque la factura pase al gasto después
  @Column({
    type: DataType.TEXT,
    allowNull: true,
  })
  declare comentario: string | null;


  @Column({
    type: DataType.STRING(255),
    allowNull: false,
  })
  declare nombreOriginal: string;


  @Column({
    type: DataType.STRING(255),
    allowNull: false,
  })
  declare nombreArchivo: string;


  @Column({
    type: DataType.STRING(500),
    allowNull: false,
  })
  declare rutaArchivo: string;


  @Column({
    type: DataType.STRING(100),
    allowNull: false,
  })
  declare tipoArchivo: string;


  @Column({
    type: DataType.BIGINT,
    allowNull: false,
  })
  declare tamano: number;

  // Giro guardado de una imagen (0, 90, 180 o 270 grados, en el sentido del reloj): algunas fotos
  // llegan volteadas y quien las revisa las endereza en el visor (pedido del usuario, 2026-12-02).
  // El archivo no se toca; el giro se aplica al verla y al armar los PDF con los documentos
  @Column({
    type: DataType.INTEGER,
    allowNull: false,
    defaultValue: 0,
  })
  declare rotacion: number;
}

export default DocumentoSolicitud;