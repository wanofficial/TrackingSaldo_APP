import { Router } from "express";
import { catalogController } from "../controllers/catalog.controller";
import { validate } from "../middlewares/validate";
import {
  catalogStatusSchema,
  createCatalogSchema,
  listCatalogsQuerySchema,
  updateCatalogSchema,
} from "../validators/catalog.validator";

// mergeParams keeps :projectId available when the router is mounted under /api/projects/:projectId.
export const catalogRoutes = Router({ mergeParams: true });

catalogRoutes.get("/", validate(listCatalogsQuerySchema, "query"), catalogController.list);
catalogRoutes.post("/", validate(createCatalogSchema), catalogController.create);
catalogRoutes.get("/:id", catalogController.getById);
catalogRoutes.put("/:id", validate(updateCatalogSchema), catalogController.update);
catalogRoutes.patch("/:id/status", validate(catalogStatusSchema), catalogController.setStatus);
catalogRoutes.delete("/:id", catalogController.remove);
