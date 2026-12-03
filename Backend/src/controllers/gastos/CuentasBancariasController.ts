import type { Request, Response } from 'express'
import {
  actualizarCuentaBancaria,
  crearCuentaBancaria,
  historialCuentaBancaria,
  listarCuentasBancarias,
  registrarSaldoBanco
} from '../../services/gastos/cuentasBancarias'
import { responderError } from './utilidades'

// Cuentas bancarias de las bolsas: Tesorería las administra y registra el saldo del banco;
// Contabilidad las consulta (2026-12-02)
export class CuentasBancariasController {

  static listar = async (_req: Request, res: Response) => {
    try {
      res.json(await listarCuentasBancarias())
    } catch (error) {
      responderError(res, error)
    }
  }

  static crear = async (req: Request, res: Response) => {
    try {
      const cuenta = await crearCuentaBancaria(req.body)
      res.status(201).json({ id: cuenta.id })
    } catch (error) {
      responderError(res, error)
    }
  }

  static actualizar = async (req: Request, res: Response) => {
    try {
      await actualizarCuentaBancaria(Number(req.params.id), req.body)
      res.json('Cuenta bancaria actualizada')
    } catch (error) {
      responderError(res, error)
    }
  }

  // POST /cuentas-bancarias/:id/saldos  { saldo, observacion? }
  static registrarSaldo = async (req: Request, res: Response) => {
    try {
      const registro = await registrarSaldoBanco(Number(req.params.id), Number(req.body.saldo), req.body.observacion || null, req.usuario.id)
      res.status(201).json({ id: registro.id, diferencia: registro.diferencia })
    } catch (error) {
      responderError(res, error)
    }
  }

  // GET /cuentas-bancarias/:id/saldos?desde=&hasta=
  static historial = async (req: Request, res: Response) => {
    try {
      res.json(await historialCuentaBancaria(Number(req.params.id), (req.query.desde as string) || null, (req.query.hasta as string) || null))
    } catch (error) {
      responderError(res, error)
    }
  }
}
