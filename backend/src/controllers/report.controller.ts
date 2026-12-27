import type { Request, Response } from "express";
import { sendSuccess } from "../utils/api-response";
import { exportService } from "../services/export.service";
import { reportService } from "../services/report.service";
import type { FundFlowFilters, ReportFilters } from "../validators/report.validator";

export const reportController = {
  async summary(_req: Request, res: Response) {
    sendSuccess(res, await reportService.summary(res.locals.query as ReportFilters));
  },

  async fundFlow(_req: Request, res: Response) {
    sendSuccess(res, await reportService.fundFlow(res.locals.query as FundFlowFilters));
  },

  async monthly(_req: Request, res: Response) {
    sendSuccess(res, await reportService.monthly(res.locals.query as ReportFilters));
  },

  async byCatalog(_req: Request, res: Response) {
    sendSuccess(res, await reportService.byCatalog(res.locals.query as ReportFilters));
  },

  async byProject(_req: Request, res: Response) {
    sendSuccess(res, await reportService.byProject(res.locals.query as ReportFilters));
  },

  async export(_req: Request, res: Response) {
    await exportService.streamWorkbook(res, res.locals.query as ReportFilters);
  },

  async exportPdf(_req: Request, res: Response) {
    await exportService.streamPdf(res, res.locals.query as ReportFilters);
  },
};
