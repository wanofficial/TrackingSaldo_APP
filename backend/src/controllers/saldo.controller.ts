import type { Request, Response } from "express";
import { sendSuccess } from "../utils/api-response";
import { routeParam } from "../utils/request";
import { saldoService } from "../services/saldo.service";
import type {
  AdjustSaldoFundsInput,
  CreateSaldoInput,
  ListSaldosQuery,
  UpdateSaldoInput,
} from "../validators/saldo.validator";

export const saldoController = {
  async list(_req: Request, res: Response) {
    const filters = res.locals.query as ListSaldosQuery;
    const result = await saldoService.listSaldos(filters);
    sendSuccess(res, result.items, 200, result.meta);
  },

  async getById(req: Request, res: Response) {
    const saldo = await saldoService.getSaldo(routeParam(req, "id"));
    sendSuccess(res, saldo);
  },

  async create(_req: Request, res: Response) {
    const input = res.locals.body as CreateSaldoInput;
    const saldo = await saldoService.createSaldo(input);
    sendSuccess(res, saldo, 201);
  },

  async update(req: Request, res: Response) {
    const input = res.locals.body as UpdateSaldoInput;
    const saldo = await saldoService.updateSaldo(routeParam(req, "id"), input);
    sendSuccess(res, saldo);
  },

  async adjustFunds(req: Request, res: Response) {
    const input = res.locals.body as AdjustSaldoFundsInput;
    const saldo = await saldoService.adjustFunds(routeParam(req, "id"), input);
    sendSuccess(res, saldo);
  },

  async remove(req: Request, res: Response) {
    const result = await saldoService.deleteSaldo(routeParam(req, "id"));
    sendSuccess(res, result);
  },
};
