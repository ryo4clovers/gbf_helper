import path from "node:path";
import { projectRoot } from "@gbf/shared/paths.mjs";

export const DEFAULT_KNOWLEDGE_PATH = path.resolve(projectRoot, "knowledge");

export const KNOWLEDGE_BASE_PATH = process.env.GBF_KNOWLEDGE_PATH ?? DEFAULT_KNOWLEDGE_PATH;
