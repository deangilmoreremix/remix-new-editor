import type { CreateToolFn, SmartVideoTool } from './types';

/**
 * Stand-in for `createTool` from `@mastra/core/tools`, used when the host does not inject the real one (unit tests, hosts
 * without Mastra installed). Same definition shape and the same behaviour that matters here: input is validated against
 * `inputSchema` before `execute` runs and the result is validated against `outputSchema`.
 *
 * In the Postmill service pass the real one: `buildSmartVideoToolList({ ...deps, createTool })`.
 */
export const localCreateTool: CreateToolFn = (definition): SmartVideoTool => ({
  ...definition,
  execute: async (inputData, context) => {
    const input = definition.inputSchema.safeParse(inputData);
    if (!input.success) {
      return { error: true, message: 'Tool input validation failed', validationErrors: input.error.issues };
    }
    const result = await definition.execute(input.data, context);
    const output = definition.outputSchema.safeParse(result);
    if (!output.success) {
      return { error: true, message: 'Tool output validation failed', validationErrors: output.error.issues };
    }
    return output.data;
  },
});
