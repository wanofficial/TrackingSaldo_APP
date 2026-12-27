import { Router } from "express";
import { saldoController } from "../controllers/saldo.controller";
import { validate } from "../middlewares/validate";
import {
  adjustSaldoFundsSchema,
  createSaldoSchema,
  listSaldosQuerySchema,
  updateSaldoSchema,
} from "../validators/saldo.validator";

export const saldoRoutes = Router();

saldoRoutes.get("/", validate(listSaldosQuerySchema, "query"), saldoController.list);
saldoRoutes.post("/", validate(createSaldoSchema), saldoController.create);
saldoRoutes.get("/:id", saldoController.getById);
saldoRoutes.put("/:id", validate(updateSaldoSchema), saldoController.update);
saldoRoutes.post("/:id/funds", validate(adjustSaldoFundsSchema), saldoController.adjustFunds);
saldoRoutes.delete("/:id", saldoController.remove);
