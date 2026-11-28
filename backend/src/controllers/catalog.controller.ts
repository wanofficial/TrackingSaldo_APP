import type { Request, Response } from "express";
import { sendSuccess } from "../utils/api-response";
import { routeParam } from "../utils/request";
import { catalogService } from "../services/catalog.service";
import type {
  CreateCatalogInput,
  ListCatalogsQuery,
  UpdateCatalogInput,
} from "../validators/catalog.validator";

export const catalogController = {
  async list(req: Request, res: Response) {
    const filters = res.locals.query as ListCatalogsQuery;
    const result = await catalogService.listCatalogs(routeParam(req, "projectId"), filters);
    sendSuccess(res, result.items, 200, result.meta);
  },

  async getById(req: Request, res: Response) {
    const catalog = await catalogService.getCatalog(
      routeParam(req, "projectId"),
      routeParam(req, "id"),
    );
    sendSuccess(res, catalog);
  },

  async create(req: Request, res: Response) {
    const input = res.locals.body as CreateCatalogInput;
    const catalog = await catalogService.createCatalog(routeParam(req, "projectId"), input);
    sendSuccess(res, catalog, 201);
  },

  async update(req: Request, res: Response) {
    const input = res.locals.body as UpdateCatalogInput;
    const catalog = await catalogService.updateCatalog(
      routeParam(req, "projectId"),
      routeParam(req, "id"),
      input,
    );
    sendSuccess(res, catalog);
  },

  async setStatus(req: Request, res: Response) {
    const { status } = res.locals.body as { status: "ACTIVE" | "INACTIVE" };
    const catalog = await catalogService.setStatus(
      routeParam(req, "projectId"),
      routeParam(req, "id"),
      status,
    );
    sendSuccess(res, catalog);
  },

  async remove(req: Request, res: Response) {
    const result = await catalogService.deleteCatalog(
      routeParam(req, "projectId"),
      routeParam(req, "id"),
    );
    sendSuccess(res, result);
  },
};
