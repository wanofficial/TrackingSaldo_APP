import { Router } from "express";
import { projectController } from "../controllers/project.controller";
import { validate } from "../middlewares/validate";
import {
  createProjectSchema,
  listProjectsQuerySchema,
  projectStatusSchema,
  updateProjectSchema,
} from "../validators/project.validator";

export const projectRoutes = Router();

projectRoutes.get("/", validate(listProjectsQuerySchema, "query"), projectController.list);
projectRoutes.post("/", validate(createProjectSchema), projectController.create);
projectRoutes.get("/:id", projectController.getById);
projectRoutes.put("/:id", validate(updateProjectSchema), projectController.update);
projectRoutes.patch("/:id/status", validate(projectStatusSchema), projectController.setStatus);
projectRoutes.delete("/:id", projectController.remove);
