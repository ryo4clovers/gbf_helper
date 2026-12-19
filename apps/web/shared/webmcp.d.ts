interface WebModelContext {
  registerTool(tool: unknown): unknown;
}
interface Document {
  readonly modelContext?: WebModelContext;
}
interface Navigator {
  readonly modelContext?: WebModelContext;
}
