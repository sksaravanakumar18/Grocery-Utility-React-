import { z } from 'zod'
import type { AppData } from './types'
import { defaultData } from './defaultData'

const itemSchema = z.object({
  id: z.string(),
  name: z.string(),
  measurementType: z.enum(['weight', 'liquid', 'count']),
  defaultUnit: z.string(),
})

const categorySchema = z.object({
  id: z.string(),
  name: z.string(),
  order: z.number(),
  items: z.array(itemSchema),
})

const orderItemSchema = z.object({
  id: z.string(),
  itemId: z.string(),
  name: z.string(),
  measurementType: z.enum(['weight', 'liquid', 'count']),
  unit: z.string(),
  quantity: z.number(),
  unitPrice: z.number().optional(),
})

const orderSchema = z.object({
  id: z.string(),
  date: z.string(),
  address: z.string().optional(),
  items: z.array(orderItemSchema),
})

const unitGroupSchema = z.object({
  baseUnit: z.string(),
  units: z.record(z.number()),
})

const appDataSchema = z.object({
  meta: z.object({
    version: z.string(),
    currency: z.string(),
    language: z.string().optional(),
    address: z.string().optional(),
  }),
  unitConfig: z.object({
    weight: unitGroupSchema,
    liquid: unitGroupSchema,
    count: unitGroupSchema,
  }),
  categories: z.array(categorySchema),
  orders: z.array(orderSchema),
})

const storageKey = 'grocery-management-data'

export const loadData = (): AppData => {
  if (typeof localStorage === 'undefined') {
    return defaultData
  }
  const raw = localStorage.getItem(storageKey)
  if (!raw) {
    return defaultData
  }
  try {
    const parsed = JSON.parse(raw)
    const validated = appDataSchema.safeParse(parsed)
    if (!validated.success) {
      return defaultData
    }
    return validated.data
  } catch {
    return defaultData
  }
}

export const saveData = (data: AppData) => {
  if (typeof localStorage === 'undefined') {
    return
  }
  localStorage.setItem(storageKey, JSON.stringify(data))
}

export const exportData = (data: AppData) =>
  JSON.stringify(data, null, 2)

export const importData = (raw: string): AppData => {
  const parsed = JSON.parse(raw)
  const validated = appDataSchema.safeParse(parsed)
  if (!validated.success) {
    throw new Error('Invalid JSON structure')
  }
  return validated.data
}
