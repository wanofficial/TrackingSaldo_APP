import path from "node:path";
import { env } from "./env";

export const uploadDirectory = path.resolve(env.UPLOAD_DIR);
