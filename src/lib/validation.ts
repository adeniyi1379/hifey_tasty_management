import { z } from "zod";

export const unitSchema = z.enum(["bag", "kg", "litre", "pack"]);
export type Unit = z.infer<typeof unitSchema>;

/** Upper bounds keep a single request from writing unbounded text or lines. */
export const MAX_LINES = 100;
export const MAX_QUANTITY = 1_000_000;

const notesField = z.string().trim().max(500, "Notes are too long").optional();

export const lineSchema = z.object({
  item_id: z.uuid("Select a valid item"),
  quantity: z.coerce
    .number()
    .positive("Quantity must be greater than zero")
    .max(MAX_QUANTITY, "Quantity is too large"),
  notes: notesField,
});

export const itemSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120, "Name is too long"),
  category: z.string().trim().max(80, "Category is too long").nullable().optional(),
  unit: unitSchema,
  reorder_level: z.coerce
    .number()
    .min(0, "Reorder level cannot be negative")
    .max(MAX_QUANTITY, "Reorder level is too large"),
  supplier_id: z.uuid("Select a valid supplier").nullable().optional(),
  active: z.boolean().optional(),
});

export const receiveSchema = z.object({
  received_at: z.iso.datetime({ offset: true }),
  supplier_id: z.uuid("Select a valid supplier").nullable().optional(),
  notes: z.string().trim().max(1000, "Notes are too long").optional(),
  lines: z
    .array(lineSchema)
    .min(1, "At least one line is required")
    .max(MAX_LINES, `A receipt can have at most ${MAX_LINES} lines`),
});

export const releaseSchema = z.object({
  collected_by: z
    .string()
    .trim()
    .min(1, "Collected by is required")
    .max(120, "Name is too long"),
  reason: z.string().trim().min(1, "Reason is required").max(500, "Reason is too long"),
  lines: z
    .array(lineSchema)
    .min(1, "At least one line is required")
    .max(MAX_LINES, `A release can have at most ${MAX_LINES} lines`),
});

export const adjustmentSchema = z.object({
  item_id: z.uuid("Select a valid item"),
  quantity_change: z
    .number()
    .refine((value) => value !== 0, "Adjustment quantity cannot be zero")
    .refine(
      (value) => Math.abs(value) <= MAX_QUANTITY,
      "Adjustment quantity is too large",
    ),
  reason: z.string().trim().min(1, "Reason is required").max(500, "Reason is too long"),
});

/** Fresh PIN re-verification for authorize/reject actions. */
export const authorizeSchema = z.object({
  pin: z.string().min(1, "PIN is required").max(12, "PIN is too long"),
});

export const rejectSchema = authorizeSchema.extend({
  reason: z.string().trim().max(500, "Reason is too long").optional(),
});

export function parseOrThrow<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new Error(first?.message ?? "Validation error");
  }
  return result.data;
}
