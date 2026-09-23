import { z } from 'zod';
import { amountSchema } from './validation.js';

export const inventoryDetailsSchema = z
  .object({
    name: z.string().trim().min(1, 'Bitte eine Bezeichnung eingeben.').max(200),
    category: z
      .string()
      .trim()
      .max(100)
      .transform((v) => v || 'Allgemein')
      .default('Allgemein'),
    unit: z
      .string()
      .trim()
      .max(40)
      .transform((v) => v || 'Stück')
      .default('Stück'),
    minimumStock: amountSchema.default(0),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();
export const inventoryCreateSchema = inventoryDetailsSchema.extend({ quantity: amountSchema });
export const inventoryMovementSchema = z
  .object({
    direction: z.enum(['in', 'out']),
    amount: amountSchema.refine((v) => v > 0, 'Die Menge muss größer als null sein.'),
    note: z.string().trim().max(2000).optional(),
  })
  .strict();
export interface InventoryItem {
  id: string;
  name: string;
  category: string;
  quantity: string;
  unit: string;
  minimumStock: string;
  status: 'LEER' | 'NIEDRIG' | 'AUSREICHEND';
  notes: string | null;
  updatedAt: string;
}
export interface InventoryPage {
  items: InventoryItem[];
  total: number;
  page: number;
  pageSize: number;
  categories: string[];
  summary: { articles: number; categories: number; low: number };
}
export interface InventoryMovement {
  id: string;
  before: string;
  change: string;
  after: string;
  note: string | null;
  createdAt: string;
  user: { icName: string };
}
