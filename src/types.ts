export type MeasurementType = 'weight' | 'liquid' | 'count'

export interface UnitConfigGroup {
  baseUnit: string
  units: Record<string, number>
}

export interface UnitConfig {
  weight: UnitConfigGroup
  liquid: UnitConfigGroup
  count: UnitConfigGroup
}

export interface Item {
  id: string
  name: string
  measurementType: MeasurementType
  defaultUnit: string
}

export interface Category {
  id: string
  name: string
  order: number
  items: Item[]
}

export interface OrderItem {
  id: string
  itemId: string
  name: string
  measurementType: MeasurementType
  unit: string
  quantity: number
  unitPrice?: number
}

export interface Order {
  id: string
  date: string
  address?: string
  items: OrderItem[]
}

export interface AppData {
  meta: {
    version: string
    currency: string
    language?: string
    address?: string
  }
  unitConfig: UnitConfig
  categories: Category[]
  orders: Order[]
}
