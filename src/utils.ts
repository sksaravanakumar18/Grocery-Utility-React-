import type { AppData, MeasurementType, OrderItem, UnitConfig } from './types'

export const createId = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36)}`

export const formatCurrency = (value: number, currency: string) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value)

export const getUnitOptions = (
  unitConfig: UnitConfig,
  measurementType: MeasurementType,
) => Object.keys(unitConfig[measurementType].units)

export const getBaseUnit = (
  unitConfig: UnitConfig,
  measurementType: MeasurementType,
) => unitConfig[measurementType].baseUnit

export const normalizeQuantity = (
  unitConfig: UnitConfig,
  measurementType: MeasurementType,
  quantity: number,
  unit: string,
) => {
  const factor = unitConfig[measurementType].units[unit] ?? 1
  return quantity * factor
}

export const computeItemPricePerBaseUnit = (
  unitConfig: UnitConfig,
  item: OrderItem,
) => {
  if (!item.unitPrice || item.quantity <= 0) {
    return null
  }
  const normalizedQuantity = normalizeQuantity(
    unitConfig,
    item.measurementType,
    item.quantity,
    item.unit,
  )
  if (normalizedQuantity <= 0) {
    return null
  }
  return item.unitPrice / normalizedQuantity
}

export const flattenItems = (data: AppData) =>
  data.categories.flatMap((category) =>
    category.items.map((item) => ({
      ...item,
      categoryId: category.id,
      categoryName: category.name,
    })),
  )
