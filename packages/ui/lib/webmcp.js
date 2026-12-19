export const EMPTY_INPUT_SCHEMA = Object.freeze({
  type: "object",
  properties: Object.freeze({}),
  additionalProperties: false,
});

export const READ_ONLY_ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false,
  idempotentHint: true,
});

export function registerTool(modelContext, definition, onRegistrationError) {
  try {
    const registration = modelContext.registerTool(definition);
    Promise.resolve(registration).catch(onRegistrationError);
  } catch (error) {
    onRegistrationError(error);
  }
}
