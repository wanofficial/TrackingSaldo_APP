import type { Request, Response } from "express";
import { sendSuccess } from "../utils/api-response";
import { routeParam } from "../utils/request";
import { projectService } from "../services/project.service";
import type {
  CreateProjectInput,
  ListProjectsQuery,
  UpdateProjectInput,
} from "../validators/project.validator";

export const projectController = {
  async list(_req: Request, res: Response) {
    const filters = res.locals.query as ListProjectsQuery;
    const result = await projectService.listProjects(filters);
    sendSuccess(res, result.items, 200, result.meta);
  },

  async getById(req: Request, res: Response) {
    const project = await projectService.getProject(routeParam(req, "id"));
    sendSuccess(res, project);
  },

  async create(_req: Request, res: Response) {
    const input = res.locals.body as CreateProjectInput;
    const project = await projectService.createProject(input);
    sendSuccess(res, project, 201);
  },

  async update(req: Request, res: Response) {
    const input = res.locals.body as UpdateProjectInput;
    const project = await projectService.updateProject(routeParam(req, "id"), input);
    sendSuccess(res, project);
  },

  async setStatus(req: Request, res: Response) {
    const { status } = res.locals.body as { status: "ACTIVE" | "COMPLETED" | "ARCHIVED" };
    const project = await projectService.setStatus(routeParam(req, "id"), status);
    sendSuccess(res, project);
  },

  async remove(req: Request, res: Response) {
    const result = await projectService.deleteProject(routeParam(req, "id"));
    sendSuccess(res, result);
  },
};
