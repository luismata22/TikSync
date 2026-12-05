import { z } from 'zod';

/**
 * Valor JSON seguro y estrictamente tipado (sin uso de any).
 */
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonArray;
export interface JsonObject {
  [key: string]: JsonValue;
}
export type JsonArray = JsonValue[];

export const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ]),
);

/**
 * Parámetros configurables de una acción de Roblox (objeto JSON clave -> valor).
 */
export const ActionParamsSchema = z.record(z.string(), JsonValueSchema);
export type ActionParams = z.infer<typeof ActionParamsSchema>;

/**
 * Parsea de forma segura un string JSON de parámetros de acción.
 * Retorna un objeto vacío si el valor es nulo, vacío o inválido.
 */
export function parseActionParamsJson(rawJson: string | null | undefined): ActionParams {
  if (!rawJson || rawJson.trim() === '') {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(rawJson);
    const result = ActionParamsSchema.safeParse(parsed);
    return result.success ? result.data : {};
  } catch {
    return {};
  }
}

/**
 * Combina los parámetros por defecto de una GameAction con las sobrescrituras
 * definidas en un EventMapping.
 */
export function mergeActionParams(
  defaultParamsJson: string | null | undefined,
  overrideParamsJson: string | null | undefined,
): ActionParams {
  const defaults = parseActionParamsJson(defaultParamsJson);
  const overrides = parseActionParamsJson(overrideParamsJson);
  return { ...defaults, ...overrides };
}
