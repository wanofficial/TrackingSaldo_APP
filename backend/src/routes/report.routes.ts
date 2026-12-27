import { Router } from "express";
import { reportController } from "../controllers/report.controller";
import { validate } from "../middlewares/validate";
import { fundFlowFilterSchema, reportFilterSchema } from "../validators/report.validator";

export const reportRoutes = Router();

reportRoutes.get("/export", validate(reportFilterSchema, "query"), reportController.export);
reportRoutes.get("/export/pdf", validate(reportFilterSchema, "query"), reportController.exportPdf);
reportRoutes.get("/summary", validate(reportFilterSchema, "query"), reportController.summary);
reportRoutes.get("/fund-flow", validate(fundFlowFilterSchema, "query"), reportController.fundFlow);
reportRoutes.get("/monthly", validate(reportFilterSchema, "query"), reportController.monthly);
reportRoutes.get("/by-catalog", validate(reportFilterSchema, "query"), reportController.byCatalog);
reportRoutes.get("/by-project", validate(reportFilterSchema, "query"), reportController.byProject);
