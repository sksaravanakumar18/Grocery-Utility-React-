import { useEffect, useMemo, useState } from 'react'
import { DndContext, PointerSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js'
import jsPDF from 'jspdf'
import html2canvas from 'html2canvas'
import { Capacitor } from '@capacitor/core'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { arrayBufferToBase64 } from './pdfFont'
import { Bar, Line } from 'react-chartjs-2'
import './App.css'
import Modal from './components/Modal'
import { loadData, saveData, exportData, importData } from './storage'
import type { AppData, Category, Item, MeasurementType, Order, OrderItem } from './types'
import {
  computeItemPricePerBaseUnit,
  createId,
  flattenItems,
  formatCurrency,
  getBaseUnit,
  getUnitOptions,
} from './utils'

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
)

type TabKey = 'categories' | 'orders' | 'dashboard' | 'importexport'

const measurementTypeLabels: Record<MeasurementType, string> = {
  weight: 'Weight',
  liquid: 'Liquid',
  count: 'Count',
}

const todayDate = () => new Date().toISOString().slice(0, 10)

const SortableItemRow = ({
  item,
  onEdit,
  onDelete,
}: {
  item: Item
  onEdit: () => void
  onDelete: () => void
}) => {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: item.id,
  })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div ref={setNodeRef} style={style} className="item-row">
      <div className="item-left">
        <button className="drag-handle small" {...attributes} {...listeners}>
          ⠿
        </button>
        <div>
          <div className="item-name">{item.name}</div>
          <div className="muted">
            {measurementTypeLabels[item.measurementType]} • Default {item.defaultUnit}
          </div>
        </div>
      </div>
      <div className="row-actions">
        <button className="ghost" onClick={onEdit}>
          Edit
        </button>
        <button className="ghost danger" onClick={onDelete}>
          Remove
        </button>
      </div>
    </div>
  )
}

const SortableCategoryCard = ({
  category,
  onEdit,
  onDelete,
  onAddItem,
  onEditItem,
  onDeleteItem,
  onReorderItems,
}: {
  category: Category
  onEdit: (category: Category) => void
  onDelete: (category: Category) => void
  onAddItem: (category: Category) => void
  onEditItem: (category: Category, item: Item) => void
  onDeleteItem: (category: Category, item: Item) => void
  onReorderItems: (categoryId: string, items: Item[]) => void
}) => {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: category.id,
  })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div ref={setNodeRef} style={style} className="card category-card">
      <div className="card-header">
        <div className="card-title">
          <button className="drag-handle" {...attributes} {...listeners}>
            ⠿
          </button>
          <div>
            <h3>{category.name}</h3>
            <span className="muted">{category.items.length} items</span>
          </div>
        </div>
        <div className="card-actions">
          <button className="ghost" onClick={() => onAddItem(category)}>
            + Add Item
          </button>
          <button className="ghost" onClick={() => onEdit(category)}>
            Edit
          </button>
          <button className="ghost danger" onClick={() => onDelete(category)}>
            Delete
          </button>
        </div>
      </div>
      <div className="item-list">
        <DndContext
          onDragEnd={(event) => {
            const { active, over } = event
            if (!over || active.id === over.id) return
            const ids = category.items.map((entry) => entry.id)
            const oldIndex = ids.indexOf(String(active.id))
            const newIndex = ids.indexOf(String(over.id))
            const reordered = arrayMove(category.items, oldIndex, newIndex)
            onReorderItems(category.id, reordered)
          }}
        >
          <SortableContext
            items={category.items.map((entry) => entry.id)}
            strategy={verticalListSortingStrategy}
          >
            {category.items.map((item) => (
              <SortableItemRow
                key={item.id}
                item={item}
                onEdit={() => onEditItem(category, item)}
                onDelete={() => onDeleteItem(category, item)}
              />
            ))}
          </SortableContext>
        </DndContext>
        {category.items.length === 0 ? (
          <div className="empty">No items yet. Add one to get started.</div>
        ) : null}
      </div>
    </div>
  )
}

export default function App() {
  const [data, setData] = useState<AppData>(() => loadData())
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard')
  const [menuOpen, setMenuOpen] = useState(false)
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null)
  const [orderView, setOrderView] = useState<'list' | 'detail'>('list')
  const [orderPage, setOrderPage] = useState(1)
  const ordersPerPage = 10
  const [orderFilters, setOrderFilters] = useState({ year: 'all', month: 'all' })

  const [categoryModalOpen, setCategoryModalOpen] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null)

  const [itemModalOpen, setItemModalOpen] = useState(false)
  const [itemName, setItemName] = useState('')
  const [itemMeasurementType, setItemMeasurementType] = useState<MeasurementType>('weight')
  const [itemDefaultUnit, setItemDefaultUnit] = useState('kg')
  const [editingItem, setEditingItem] = useState<Item | null>(null)
  const [itemCategoryId, setItemCategoryId] = useState<string | null>(null)

  const [manualAddOpen, setManualAddOpen] = useState(false)
  const [manualSearch, setManualSearch] = useState('')
  const [manualSelection, setManualSelection] = useState<Record<string, boolean>>({})
  const [manualCustomName, setManualCustomName] = useState('')
  const [manualCustomType, setManualCustomType] = useState<MeasurementType>('weight')
  const [manualCustomUnit, setManualCustomUnit] = useState(data.unitConfig.weight.baseUnit)

  const [importError, setImportError] = useState<string | null>(null)
  const [importSuccess, setImportSuccess] = useState<string | null>(null)
  const [exportSuccess, setExportSuccess] = useState<string | null>(null)
  const [orderExportSuccess, setOrderExportSuccess] = useState<string | null>(null)
  const [orderShareMessage, setOrderShareMessage] = useState<string | null>(null)
  const [addressDraft, setAddressDraft] = useState(data.meta.address ?? '')
  const [deleteOrderId, setDeleteOrderId] = useState<string | null>(null)
  const [filters, setFilters] = useState({
    year: 'all',
    month: 'all',
    itemId: 'all',
  })

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
  )

  useEffect(() => {
    saveData(data)
  }, [data])

  useEffect(() => {
    setAddressDraft(data.meta.address ?? '')
  }, [data.meta.address])

  useEffect(() => {
    if (!activeOrderId && data.orders.length > 0) {
      setActiveOrderId(data.orders[0].id)
    }
  }, [activeOrderId, data.orders])

  useEffect(() => {
    if (activeOrderId) {
      setOrderView('detail')
    }
  }, [activeOrderId])

  const sortedCategories = useMemo(
    () => [...data.categories].sort((a, b) => a.order - b.order),
    [data.categories],
  )

  const allItems = useMemo(() => flattenItems(data), [data])

  const activeOrder = useMemo(
    () => data.orders.find((order) => order.id === activeOrderId) ?? null,
    [data.orders, activeOrderId],
  )

  const availableOrderYears = useMemo(() => {
    const years = new Set<string>()
    data.orders.forEach((order) => years.add(order.date.slice(0, 4)))
    return Array.from(years).sort()
  }, [data.orders])

  const filteredOrders = useMemo(() => {
    return [...data.orders]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((order) => {
        if (orderFilters.year !== 'all' && order.date.slice(0, 4) !== orderFilters.year) {
          return false
        }
        if (
          orderFilters.month !== 'all' &&
          Number(order.date.slice(5, 7)) !== Number(orderFilters.month)
        ) {
          return false
        }
        return true
      })
  }, [data.orders, orderFilters])

  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / ordersPerPage))
  const pagedOrders = useMemo(() => {
    const start = (orderPage - 1) * ordersPerPage
    return filteredOrders.slice(start, start + ordersPerPage)
  }, [filteredOrders, orderPage])

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const ids = sortedCategories.map((category) => category.id)
    const oldIndex = ids.indexOf(String(active.id))
    const newIndex = ids.indexOf(String(over.id))
    const reordered = arrayMove(sortedCategories, oldIndex, newIndex).map((category, index) => ({
      ...category,
      order: index + 1,
    }))
    setData((prev) => ({
      ...prev,
      categories: reordered,
    }))
  }

  const openAddCategory = () => {
    setEditingCategoryId(null)
    setCategoryName('')
    setCategoryModalOpen(true)
  }

  const openEditCategory = (category: Category) => {
    setEditingCategoryId(category.id)
    setCategoryName(category.name)
    setCategoryModalOpen(true)
  }

  const handleSaveCategory = () => {
    if (!categoryName.trim()) return
    if (editingCategoryId) {
      setData((prev) => ({
        ...prev,
        categories: prev.categories.map((category) =>
          category.id === editingCategoryId
            ? { ...category, name: categoryName.trim() }
            : category,
        ),
      }))
    } else {
      const nextOrder = prevOrderValue(data)
      const newCategory: Category = {
        id: createId('cat'),
        name: categoryName.trim(),
        order: nextOrder,
        items: [],
      }
      setData((prev) => ({
        ...prev,
        categories: [...prev.categories, newCategory],
      }))
    }
    setCategoryModalOpen(false)
  }

  const handleDeleteCategory = (category: Category) => {
    setData((prev) => ({
      ...prev,
      categories: prev.categories.filter((entry) => entry.id !== category.id),
    }))
  }

  const openAddItem = (category: Category) => {
    setItemCategoryId(category.id)
    setItemName('')
    setItemMeasurementType('weight')
    setItemDefaultUnit(data.unitConfig.weight.baseUnit)
    setEditingItem(null)
    setItemModalOpen(true)
  }

  const openEditItem = (category: Category, item: Item) => {
    setItemCategoryId(category.id)
    setItemName(item.name)
    setItemMeasurementType(item.measurementType)
    setItemDefaultUnit(item.defaultUnit)
    setEditingItem(item)
    setItemModalOpen(true)
  }

  const handleSaveItem = () => {
    if (!itemCategoryId || !itemName.trim()) return
    setData((prev) => ({
      ...prev,
      categories: prev.categories.map((category) => {
        if (category.id !== itemCategoryId) return category
        if (editingItem) {
          return {
            ...category,
            items: category.items.map((entry) =>
              entry.id === editingItem.id
                ? {
                    ...entry,
                    name: itemName.trim(),
                    measurementType: itemMeasurementType,
                    defaultUnit: itemDefaultUnit,
                  }
                : entry,
            ),
          }
        }
        return {
          ...category,
          items: [
            ...category.items,
            {
              id: createId('item'),
              name: itemName.trim(),
              measurementType: itemMeasurementType,
              defaultUnit: itemDefaultUnit,
            },
          ],
        }
      }),
    }))
    setItemModalOpen(false)
  }

  const handleDeleteItem = (category: Category, item: Item) => {
    setData((prev) => ({
      ...prev,
      categories: prev.categories.map((entry) =>
        entry.id === category.id
          ? { ...entry, items: entry.items.filter((row) => row.id !== item.id) }
          : entry,
      ),
    }))
  }

  const handleReorderItems = (categoryId: string, items: Item[]) => {
    setData((prev) => ({
      ...prev,
      categories: prev.categories.map((category) =>
        category.id === categoryId ? { ...category, items } : category,
      ),
    }))
  }

  const createOrder = () => {
    const newOrder: Order = {
      id: createId('order'),
      date: todayDate(),
      address: data.meta.address,
      items: [],
    }
    setData((prev) => ({
      ...prev,
      orders: [newOrder, ...prev.orders],
    }))
    setActiveOrderId(newOrder.id)
    setOrderView('detail')
  }

  const handleOrderDateChange = (date: string) => {
    if (!activeOrderId) return
    setData((prev) => ({
      ...prev,
      orders: prev.orders.map((order) =>
        order.id === activeOrderId ? { ...order, date } : order,
      ),
    }))
  }

  const handleOrderAddressChange = (address: string) => {
    if (!activeOrderId) return
    setData((prev) => ({
      ...prev,
      orders: prev.orders.map((order) =>
        order.id === activeOrderId ? { ...order, address } : order,
      ),
    }))
  }

  const addItemsToOrder = (items: Item[]) => {
    let createdOrderId: string | null = null
    setData((prev) => {
      let targetOrderId = activeOrderId ?? prev.orders[0]?.id
      let nextOrders = prev.orders
      if (!targetOrderId) {
        const newOrder: Order = {
          id: createId('order'),
          date: todayDate(),
          address: prev.meta.address,
          items: [],
        }
        createdOrderId = newOrder.id
        targetOrderId = newOrder.id
        nextOrders = [newOrder, ...prev.orders]
      }

      return {
        ...prev,
        orders: nextOrders.map((order) => {
          if (order.id !== targetOrderId) return order
          const existing = new Set(order.items.map((row) => row.itemId))
          const newItems: OrderItem[] = items
            .filter((entry) => !existing.has(entry.id))
            .map((entry) => ({
              id: createId('order-item'),
              itemId: entry.id,
              name: entry.name,
              measurementType: entry.measurementType,
              unit: entry.defaultUnit,
              quantity: 0,
            }))
          return {
            ...order,
            items: [...order.items, ...newItems],
          }
        }),
      }
    })
    if (createdOrderId) {
      setActiveOrderId(createdOrderId)
      setOrderView('detail')
    }
  }

  const addCustomItemToOrder = (name: string, measurementType: MeasurementType, unit: string) => {
    if (!name.trim()) return
    let createdOrderId: string | null = null
    setData((prev) => {
      let targetOrderId = activeOrderId ?? prev.orders[0]?.id
      let nextOrders = prev.orders
      if (!targetOrderId) {
        const newOrder: Order = {
          id: createId('order'),
          date: todayDate(),
          address: prev.meta.address,
          items: [],
        }
        createdOrderId = newOrder.id
        targetOrderId = newOrder.id
        nextOrders = [newOrder, ...prev.orders]
      }

      const customItem: OrderItem = {
        id: createId('order-item'),
        itemId: createId('custom'),
        name: name.trim(),
        measurementType,
        unit,
        quantity: 0,
      }

      return {
        ...prev,
        orders: nextOrders.map((order) =>
          order.id === targetOrderId
            ? { ...order, items: [...order.items, customItem] }
            : order,
        ),
      }
    })
    if (createdOrderId) {
      setActiveOrderId(createdOrderId)
      setOrderView('detail')
    }
  }

  const updateOrderItem = (orderItemId: string, patch: Partial<OrderItem>) => {
    if (!activeOrderId) return
    setData((prev) => ({
      ...prev,
      orders: prev.orders.map((order) =>
        order.id === activeOrderId
          ? {
              ...order,
              items: order.items.map((item) =>
                item.id === orderItemId ? { ...item, ...patch } : item,
              ),
            }
          : order,
      ),
    }))
  }

  const removeOrderItem = (orderItemId: string) => {
    if (!activeOrderId) return
    setData((prev) => ({
      ...prev,
      orders: prev.orders.map((order) =>
        order.id === activeOrderId
          ? {
              ...order,
              items: order.items.filter((item) => item.id !== orderItemId),
            }
          : order,
      ),
    }))
  }

  const handleManualAdd = () => {
    const selected = allItems.filter((item) => manualSelection[item.id])
    addItemsToOrder(selected)
    if (manualCustomName.trim()) {
      addCustomItemToOrder(manualCustomName, manualCustomType, manualCustomUnit)
    }
    setManualSelection({})
    setManualSearch('')
    setManualCustomName('')
    setManualCustomType('weight')
    setManualCustomUnit(data.unitConfig.weight.baseUnit)
    setManualAddOpen(false)
  }

  const requestDeleteOrder = (orderId: string) => {
    setDeleteOrderId(orderId)
  }

  const confirmDeleteOrder = () => {
    if (!deleteOrderId) return
    setData((prev) => {
      const remainingOrders = prev.orders.filter((order) => order.id !== deleteOrderId)
      if (activeOrderId === deleteOrderId) {
        const nextOrderId = remainingOrders[0]?.id ?? null
        setActiveOrderId(nextOrderId)
        setOrderView(nextOrderId ? 'detail' : 'list')
      }
      return { ...prev, orders: remainingOrders }
    })
    setDeleteOrderId(null)
  }

  const handleExport = () => {
    const json = exportData(data)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `grocery-data-${todayDate()}.json`
    anchor.click()
    URL.revokeObjectURL(url)
    setExportSuccess('Export completed. File downloaded.')
    setTimeout(() => setExportSuccess(null), 3000)
  }

  const handleImport = async (file: File | null) => {
    if (!file) return
    try {
      const raw = await file.text()
      const imported = importData(raw)
      setData(imported)
      setImportError(null)
      setImportSuccess('Import successful. Data replaced.')
      setTimeout(() => setImportSuccess(null), 3000)
    } catch (error) {
      setImportError((error as Error).message)
      setImportSuccess(null)
    }
  }

  const normalizeEntries = useMemo(() => {
    return data.orders.flatMap((order) =>
      order.items
        .map((item) => {
          const pricePerBase = computeItemPricePerBaseUnit(data.unitConfig, item)
          if (!pricePerBase) return null
          return {
            orderId: order.id,
            itemId: item.itemId,
            itemName: item.name,
            measurementType: item.measurementType,
            baseUnit: getBaseUnit(data.unitConfig, item.measurementType),
            pricePerBase,
            date: order.date,
          }
        })
        .filter(Boolean),
    ) as {
      orderId: string
      itemId: string
      itemName: string
      measurementType: MeasurementType
      baseUnit: string
      pricePerBase: number
      date: string
    }[]
  }, [data])

  const filteredEntries = useMemo(() => {
    return normalizeEntries.filter((entry) => {
      if (filters.itemId !== 'all' && entry.itemId !== filters.itemId) return false
      if (filters.year !== 'all' && entry.date.slice(0, 4) !== filters.year) return false
      if (filters.month !== 'all' && Number(entry.date.slice(5, 7)) !== Number(filters.month)) return false
      return true
    })
  }, [normalizeEntries, filters])

  const availableYears = useMemo(() => {
    const years = new Set<string>()
    data.orders.forEach((order) => years.add(order.date.slice(0, 4)))
    return Array.from(years).sort()
  }, [data.orders])

  const monthlyTrend = useMemo(() => {
    const year = filters.year === 'all' ? availableYears.at(-1) : filters.year
    const points = Array.from({ length: 12 }, (_, index) => {
      const month = index + 1
      const entries = normalizeEntries.filter((entry) => {
        if (year && entry.date.slice(0, 4) !== year) return false
        if (filters.itemId !== 'all' && entry.itemId !== filters.itemId) return false
        return Number(entry.date.slice(5, 7)) === month
      })
      const average =
        entries.reduce((sum, entry) => sum + entry.pricePerBase, 0) /
        (entries.length || 1)
      return Number.isFinite(average) ? average : 0
    })
    return {
      labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      datasets: [
        {
          label: 'Average price (base unit)',
          data: points,
          borderColor: '#2563eb',
          backgroundColor: 'rgba(37, 99, 235, 0.2)',
          tension: 0.35,
        },
      ],
    }
  }, [availableYears, filters.itemId, filters.year, normalizeEntries])

  const yearlyTrend = useMemo(() => {
    const labels = availableYears.length ? availableYears : ['Year']
    const points = labels.map((year) => {
      const entries = normalizeEntries.filter((entry) => {
        if (entry.date.slice(0, 4) !== year) return false
        if (filters.itemId !== 'all' && entry.itemId !== filters.itemId) return false
        return true
      })
      const average =
        entries.reduce((sum, entry) => sum + entry.pricePerBase, 0) /
        (entries.length || 1)
      return Number.isFinite(average) ? average : 0
    })
    return {
      labels,
      datasets: [
        {
          label: 'Average price (base unit)',
          data: points,
          backgroundColor: 'rgba(59, 130, 246, 0.45)',
        },
      ],
    }
  }, [availableYears, filters.itemId, normalizeEntries])

  const priceStats = useMemo(() => {
    if (filteredEntries.length === 0) {
      return null
    }
    const sorted = [...filteredEntries].sort((a, b) => a.date.localeCompare(b.date))
    const first = sorted[0].pricePerBase
    const last = sorted.at(-1)?.pricePerBase ?? first
    const increasePercent = first ? ((last - first) / first) * 100 : 0
    const average =
      filteredEntries.reduce((sum, entry) => sum + entry.pricePerBase, 0) /
      filteredEntries.length
    return {
      average,
      increasePercent,
      baseUnit: filteredEntries[0].baseUnit,
    }
  }, [filteredEntries])

  const inflationLeaders = useMemo(() => {
    const group: Record<string, { first: number; last: number; name: string }> = {}
    normalizeEntries
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((entry) => {
        if (!group[entry.itemId]) {
          group[entry.itemId] = {
            first: entry.pricePerBase,
            last: entry.pricePerBase,
            name: entry.itemName,
          }
        }
        group[entry.itemId].last = entry.pricePerBase
      })
    const list = Object.entries(group).map(([id, stats]) => ({
      id,
      name: stats.name,
      increasePercent: stats.first
        ? ((stats.last - stats.first) / stats.first) * 100
        : 0,
    }))
    return list.sort((a, b) => b.increasePercent - a.increasePercent)
  }, [normalizeEntries])

  const missingPriceCount = activeOrder
    ? activeOrder.items.filter((item) => !item.unitPrice || item.unitPrice <= 0).length
    : 0

  const exportPriceCsv = () => {
    const header = ['date', 'item', 'pricePerBaseUnit', 'baseUnit']
    const rows = normalizeEntries.map((entry) => [
      entry.date,
      entry.itemName,
      entry.pricePerBase.toFixed(2),
      entry.baseUnit,
    ])
    const csv = [header, ...rows].map((row) => row.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `price-report-${todayDate()}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  async function buildOrderPdf(order: Order) {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' })
    const pageWidth = doc.internal.pageSize.getWidth()
    const pageHeight = doc.internal.pageSize.getHeight()

    const categoryMap = new Map<string, string>()
    data.categories.forEach((category) => {
      category.items.forEach((item) => categoryMap.set(item.id, category.name))
    })

    const wrapper = document.createElement('div')
    wrapper.style.position = 'fixed'
    wrapper.style.left = '-9999px'
    wrapper.style.top = '0'
    wrapper.style.width = '794px'
    wrapper.style.background = '#ffffff'
    wrapper.style.color = '#0f172a'
    wrapper.style.padding = '24px 20px'
    wrapper.style.fontFamily = '"Noto Sans Tamil", "Noto Sans", Arial, sans-serif'
    wrapper.style.fontSize = '12px'
    wrapper.style.lineHeight = '1.4'

    const orderAddress = order.address ?? data.meta.address

    const header = document.createElement('div')
    header.style.marginBottom = '12px'
    header.innerHTML = `
      <div style="font-size:16px; font-weight:700;">Grocery Order</div>
      ${
        orderAddress
          ? `<div style="font-size:12px; margin-top:4px; white-space:pre-wrap;">${orderAddress}</div>`
          : ''
      }
      <div style="font-size:12px; margin-top:4px;">Order #${order.id.slice(-4)}</div>
      <div style="font-size:12px;">Date: ${order.date}</div>
    `

    const list = document.createElement('div')
    list.style.columnCount = '2'
    list.style.columnGap = '24px'
    list.style.columnRule = '1px solid #e2e8f0'

    const grouped: Record<string, OrderItem[]> = {}
    order.items.forEach((item) => {
      const categoryName = categoryMap.get(item.itemId) ?? 'Other Items'
      if (!grouped[categoryName]) grouped[categoryName] = []
      grouped[categoryName].push(item)
    })

    const categoryOrder = data.categories
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((category) => category.name)
    const orderedCategoryNames = Array.from(
      new Set([...categoryOrder, ...Object.keys(grouped)]),
    ).filter((name) => grouped[name])

    let itemIndex = 1
    orderedCategoryNames.forEach((categoryName) => {
      const section = document.createElement('div')
      section.style.breakInside = 'avoid'
      section.style.marginBottom = '12px'
      section.innerHTML = `
        <div style="font-weight:700; margin-bottom:6px; color:#1e293b;">${categoryName}</div>
      `

      grouped[categoryName].forEach((item) => {
        const block = document.createElement('div')
        block.style.breakInside = 'avoid'
        block.style.marginBottom = '8px'
        const unitPriceValue = item.unitPrice ?? 0
        const unitPriceDisplay = unitPriceValue
          ? formatCurrency(unitPriceValue, data.meta.currency)
          : '-'
        const totalValue = unitPriceValue * item.quantity
        const totalDisplay = totalValue
          ? formatCurrency(totalValue, data.meta.currency)
          : '-'
        block.innerHTML = `
          <div style="display:grid; grid-template-columns: 1fr 60px 70px 70px; gap:6px; align-items:baseline;">
            <div style="font-weight:400; white-space:normal; word-break:break-word;">${itemIndex}. ${item.name}</div>
            <div style="color:#0f172a; font-weight:400; white-space:nowrap; text-align:right;">${item.quantity} ${item.unit}</div>
            <div style="color:#0f172a; font-weight:400; white-space:nowrap; text-align:right;">${unitPriceDisplay}</div>
            <div style="color:#0f172a; font-weight:400; white-space:nowrap; text-align:right;">${totalDisplay}</div>
          </div>
        `
        section.appendChild(block)
        itemIndex += 1
      })

      list.appendChild(section)
    })

    wrapper.appendChild(header)
    wrapper.appendChild(list)



    document.body.appendChild(wrapper)

    await (document as unknown as { fonts?: FontFaceSet }).fonts?.ready

    const canvas = await html2canvas(wrapper, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
    })

    document.body.removeChild(wrapper)

    const imgData = canvas.toDataURL('image/png')
    const imgWidth = pageWidth
    const imgHeight = (canvas.height * pageWidth) / canvas.width
    let heightLeft = imgHeight
    let position = 0

    doc.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight)
    heightLeft -= pageHeight

    while (heightLeft > 0) {
      position -= pageHeight
      doc.addPage()
      doc.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight)
      heightLeft -= pageHeight
    }

    return { doc, hasTamilFont: true }
  }

  const exportOrderPdf = async (order: Order) => {
    const { doc } = await buildOrderPdf(order)
    doc.save(`order-${order.id.slice(-4)}-${order.date}.pdf`)
    setOrderExportSuccess('Order PDF exported.')
    setTimeout(() => setOrderExportSuccess(null), 3000)
  }

  const shareOrderPdf = async (order: Order) => {
    try {
      const { doc } = await buildOrderPdf(order)
      const fileName = `order-${order.id.slice(-4)}-${order.date}.pdf`

      if (!Capacitor.isNativePlatform()) {
        doc.save(fileName)
        setOrderShareMessage('Downloaded PDF. Share it via WhatsApp manually.')
        setTimeout(() => setOrderShareMessage(null), 4000)
        return
      }

      const buffer = doc.output('arraybuffer') as ArrayBuffer
      const base64 = arrayBufferToBase64(buffer)
      const writeResult = await Filesystem.writeFile({
        path: fileName,
        data: base64,
        directory: Directory.Cache,
      })

      const addressText = (order.address ?? data.meta.address)
        ? `\nAddress: ${order.address ?? data.meta.address}`
        : ''
      await Share.share({
        title: 'Share Grocery Order',
        text: `Order #${order.id.slice(-4)} (${order.date})${addressText}`,
        files: [writeResult.uri],
      })

      setOrderShareMessage('Share sheet opened. Choose WhatsApp to send.')
      setTimeout(() => setOrderShareMessage(null), 4000)
    } catch (error) {
      setOrderShareMessage(`Share failed: ${(error as Error).message}`)
      setTimeout(() => setOrderShareMessage(null), 4000)
    }
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="logo">🧺</div>
          <div>
            <h2>Grocery Manager</h2>
          </div>
        </div>
        <nav className="nav">
          <button
            className={activeTab === 'dashboard' ? 'active' : ''}
            onClick={() => {
              setActiveTab('dashboard')
              setMenuOpen(false)
            }}
          >
            Dashboard
          </button>
          <button
            className={activeTab === 'orders' ? 'active' : ''}
            onClick={() => {
              setActiveTab('orders')
              setMenuOpen(false)
            }}
          >
            Orders
          </button>
          <button
            className={activeTab === 'categories' ? 'active' : ''}
            onClick={() => {
              setActiveTab('categories')
              setMenuOpen(false)
            }}
          >
            Categories
          </button>
          <button
            className={activeTab === 'importexport' ? 'active' : ''}
            onClick={() => {
              setActiveTab('importexport')
              setMenuOpen(false)
            }}
          >
            Import/Export
          </button>
        </nav>
        <div className="sidebar-footer">
          <div className="meta">Currency: {data.meta.currency}</div>
          <div className="meta">Version: {data.meta.version}</div>
        </div>
      </aside>

      {menuOpen && <div className="mobile-overlay" onClick={() => setMenuOpen(false)} />}
      <main className="main">
        <div className="mobile-header">
          <button className="icon-button menu-toggle" onClick={() => setMenuOpen(true)}>
            ☰
          </button>
          <span className="mobile-title">Grocery Manager</span>
        </div>
        {activeTab === 'categories' && (
          <section className="page">
            <header className="page-header">
              <div>
                <h1>Categories</h1>
                <p className="muted">Drag & drop to reorder and manage items.</p>
              </div>
              <button className="primary" onClick={openAddCategory}>
                + Add Category
              </button>
            </header>
            <DndContext sensors={dndSensors} onDragEnd={handleDragEnd}>
              <SortableContext
                items={sortedCategories.map((c) => c.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="grid">
                  {sortedCategories.map((category) => (
                    <SortableCategoryCard
                      key={category.id}
                      category={category}
                      onEdit={openEditCategory}
                      onDelete={handleDeleteCategory}
                      onAddItem={openAddItem}
                      onEditItem={openEditItem}
                      onDeleteItem={handleDeleteItem}
                      onReorderItems={handleReorderItems}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </section>
        )}

        {activeTab === 'orders' && (
          <section className="page">
            <header className="page-header">
              <div>
                <h1>Orders</h1>
                <p className="muted">Add all items or manually pick from categories.</p>
              </div>
              <div className="header-actions">
                <button className="ghost" onClick={createOrder}>
                  + New Order
                </button>
                <button
                  className="ghost"
                  onClick={() => activeOrder && exportOrderPdf(activeOrder)}
                  disabled={!activeOrder}
                >
                  Export PDF
                </button>
                <button
                  className="ghost"
                  onClick={() => activeOrder && shareOrderPdf(activeOrder)}
                  disabled={!activeOrder}
                >
                  Share PDF
                </button>
                <button className="primary" onClick={() => addItemsToOrder(allItems)}>
                  Add All Items
                </button>
                <button className="ghost" onClick={() => setManualAddOpen(true)}>
                  Manual Add
                </button>
              </div>
            </header>

            {orderExportSuccess && <div className="success">{orderExportSuccess}</div>}
            {orderShareMessage && <div className="success">{orderShareMessage}</div>}

            {missingPriceCount > 0 && (
              <div className="notice">
                Backup reminder: {missingPriceCount} item(s) missing price. Update after delivery.
              </div>
            )}

            {orderView === 'list' && (
              <div className="card">
                <div className="filters">
                  <div className="field">
                    <label>Year</label>
                    <select
                      value={orderFilters.year}
                      onChange={(event) => {
                        setOrderPage(1)
                        setOrderFilters((prev) => ({ ...prev, year: event.target.value }))
                      }}
                    >
                      <option value="all">All</option>
                      {availableOrderYears.map((year) => (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Month</label>
                    <select
                      value={orderFilters.month}
                      onChange={(event) => {
                        setOrderPage(1)
                        setOrderFilters((prev) => ({ ...prev, month: event.target.value }))
                      }}
                    >
                      <option value="all">All</option>
                      {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                        <option key={month} value={month}>
                          {month.toString().padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="order-list">
                  {pagedOrders.map((order) => (
                    <button
                      type="button"
                      key={order.id}
                      className="order-card"
                      onClick={() => {
                        setActiveOrderId(order.id)
                        setOrderView('detail')
                      }}
                    >
                      <div>Order #{order.id.slice(-4)}</div>
                      <span className="muted">{order.date}</span>
                    </button>
                  ))}
                  {filteredOrders.length === 0 && (
                    <div className="empty">No orders found for the selected period.</div>
                  )}
                </div>
                {filteredOrders.length > 0 && (
                  <div className="pagination">
                    <button
                      className="ghost"
                      onClick={() => setOrderPage((prev) => Math.max(1, prev - 1))}
                      disabled={orderPage === 1}
                    >
                      Previous
                    </button>
                    <span className="muted">
                      Page {orderPage} of {totalOrderPages}
                    </span>
                    <button
                      className="ghost"
                      onClick={() => setOrderPage((prev) => Math.min(totalOrderPages, prev + 1))}
                      disabled={orderPage === totalOrderPages}
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            )}

            {orderView === 'detail' && (
              <div className="order-detail">
                <button className="ghost back-button" onClick={() => setOrderView('list')}>
                  ← Back to Orders
                </button>
                {activeOrder ? (
                  <div className="card">
                    <div className="card-header">
                      <div>
                        <h2>Order #{activeOrder.id.slice(-4)}</h2>
                        <div className="muted">{activeOrder.items.length} items</div>
                      </div>
                      <div className="card-actions">
                        <div className="field">
                          <label>Date</label>
                          <input
                            type="date"
                            value={activeOrder.date}
                            onChange={(event) => handleOrderDateChange(event.target.value)}
                          />
                        </div>
                        <button
                          className="ghost danger order-delete"
                          onClick={() => requestDeleteOrder(activeOrder.id)}
                        >
                          Delete Order
                        </button>
                      </div>
                    </div>

                    <div className="table">
                      <div className="table-row header">
                        <span>#</span>
                        <span>Item</span>
                        <span>Qty</span>
                        <span>Price</span>
                        <span>Total</span>
                      </div>
                      {activeOrder.items.map((item, index) => {
                        const total = (item.unitPrice ?? 0) * item.quantity
                        const unitOptions = getUnitOptions(data.unitConfig, item.measurementType)
                        return (
                          <div key={item.id} className="table-row">
                            <span className="muted">{index + 1}</span>
                            <div className="item-cell">
                              <input
                                type="text"
                                value={item.name}
                                onChange={(event) =>
                                  updateOrderItem(item.id, { name: event.target.value })
                                }
                              />
                              <button
                                className="icon-button danger"
                                aria-label="Remove item"
                                onClick={() => removeOrderItem(item.id)}
                              >
                                ✕
                              </button>
                            </div>
                            <div className="qty-unit">
                              <input
                                type="number"
                                min={0}
                                value={item.quantity === 0 ? '' : item.quantity}
                                onChange={(event) =>
                                  updateOrderItem(item.id, {
                                    quantity:
                                      event.target.value === ''
                                        ? 0
                                        : Number(event.target.value),
                                  })
                                }
                              />
                              <select
                                value={item.unit}
                                onChange={(event) =>
                                  updateOrderItem(item.id, { unit: event.target.value })
                                }
                              >
                                {unitOptions.map((unit) => (
                                  <option key={unit} value={unit}>
                                    {unit}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <input
                              type="number"
                              min={0}
                              placeholder="Enter price"
                              value={item.unitPrice ?? ''}
                              onChange={(event) =>
                                updateOrderItem(item.id, {
                                  unitPrice: event.target.value === ''
                                    ? undefined
                                    : Number(event.target.value),
                                })
                              }
                            />
                            <span>{total ? formatCurrency(total, data.meta.currency) : '-'}</span>
                          </div>
                        )
                      })}
                      {activeOrder.items.length === 0 && (
                        <div className="empty">Add items to start this order.</div>
                      )}
                    </div>

                    <div className="field">
                      <label>Address (per order)</label>
                      <textarea
                        rows={3}
                        placeholder="Uses default from settings, edit per order"
                        value={activeOrder.address ?? ''}
                        onChange={(event) => handleOrderAddressChange(event.target.value)}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="empty">Select or create an order to edit.</div>
                )}
              </div>
            )}
          </section>
        )}

        {activeTab === 'dashboard' && (
          <section className="page">
            <header className="page-header">
              <div>
                <h1>Price Hike Dashboard</h1>
                <p className="muted">All calculations normalized to base units.</p>
              </div>
              <div className="header-actions">
                <button className="ghost" onClick={exportPriceCsv}>
                  Export CSV
                </button>
              </div>
            </header>

            <div className="filters">
              <div className="field">
                <label>Year</label>
                <select
                  value={filters.year}
                  onChange={(event) => setFilters((prev) => ({ ...prev, year: event.target.value }))}
                >
                  <option value="all">All</option>
                  {availableYears.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Month</label>
                <select
                  value={filters.month}
                  onChange={(event) => setFilters((prev) => ({ ...prev, month: event.target.value }))}
                >
                  <option value="all">All</option>
                  {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                    <option key={month} value={month}>
                      {month.toString().padStart(2, '0')}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Item</label>
                <select
                  value={filters.itemId}
                  onChange={(event) => setFilters((prev) => ({ ...prev, itemId: event.target.value }))}
                >
                  <option value="all">All Items</option>
                  {allItems.map((item) => (
                    <option key={`${item.id}-${item.name}`} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid two">
              <div className="card">
                <h3>Monthly Trend</h3>
                <Line
                  data={monthlyTrend}
                  options={{ responsive: true, plugins: { legend: { display: false } } }}
                />
              </div>
              <div className="card">
                <h3>Yearly Trend</h3>
                <Bar
                  data={yearlyTrend}
                  options={{ responsive: true, plugins: { legend: { display: false } } }}
                />
              </div>
            </div>

            <div className="grid two">
              <div className="card">
                <h3>Average Price</h3>
                <div className="stat">
                  {priceStats
                    ? `${formatCurrency(priceStats.average, data.meta.currency)} / ${priceStats.baseUnit}`
                    : 'No data'}
                </div>
                <p className="muted">
                  {priceStats
                    ? `Increase from first record: ${priceStats.increasePercent.toFixed(1)}%`
                    : 'Add prices to see trends.'}
                </p>
              </div>
              <div className="card">
                <h3>Highest Inflation Items</h3>
                <div className="item-list">
                  {inflationLeaders.length === 0 && <div className="empty">No price history yet.</div>}
                  {inflationLeaders.slice(0, 5).map((item) => (
                    <div
                      key={`${item.id}-${item.name}`}
                      className={`item-row ${item.increasePercent > 10 ? 'highlight' : ''}`}
                    >
                      <div>{item.name}</div>
                      <div className="muted">{item.increasePercent.toFixed(1)}%</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'importexport' && (
          <section className="page">
            <header className="page-header">
              <div>
                <h1>Import / Export JSON</h1>
                <p className="muted">Export or replace data across devices.</p>
              </div>
              <div className="inline-actions">
                <button className="ghost" onClick={handleExport}>
                  Export JSON
                </button>
                <label className="ghost">
                  Import JSON
                  <input
                    type="file"
                    accept="application/json"
                    onChange={(event) => handleImport(event.target.files?.[0] ?? null)}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
            </header>
            <div className="grid two">
              <div className="card">
                <h3>Export</h3>
                <p className="muted">Download full JSON including categories, items, orders, and config.</p>
                <button className="primary" onClick={handleExport}>Export JSON</button>
                {exportSuccess && <div className="success">{exportSuccess}</div>}
              </div>
              <div className="card">
                <h3>Import</h3>
                <p className="muted">Upload a JSON file to replace current in-memory data.</p>
                <button className="ghost" onClick={() => document.getElementById('import-json')?.click()}>
                  Choose File
                </button>
                <input
                  id="import-json"
                  type="file"
                  accept="application/json"
                  onChange={(event) => handleImport(event.target.files?.[0] ?? null)}
                  style={{ display: 'none' }}
                />
                {importSuccess && <div className="success">{importSuccess}</div>}
                {importError && <div className="error">{importError}</div>}
              </div>
            </div>
            <div className="card">
              <h3>Delivery Address</h3>
              <p className="muted">This address is added at the end of the order PDF.</p>
              <textarea
                rows={4}
                placeholder="Enter shop address or delivery notes"
                value={addressDraft}
                onChange={(event) => setAddressDraft(event.target.value)}
              />
              <div className="row-actions">
                <button
                  className="primary"
                  onClick={() =>
                    setData((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, address: addressDraft.trim() || undefined },
                    }))
                  }
                >
                  Save Address
                </button>
              </div>
            </div>
          </section>
        )}
      </main>

      <Modal
        title={editingCategoryId ? 'Edit Category' : 'Add Category'}
        isOpen={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        footer={
          <>
            <button className="ghost" onClick={() => setCategoryModalOpen(false)}>
              Cancel
            </button>
            <button className="primary" onClick={handleSaveCategory}>
              Save
            </button>
          </>
        }
      >
        <div className="field">
          <label>Category Name</label>
          <input
            value={categoryName}
            onChange={(event) => setCategoryName(event.target.value)}
            placeholder="e.g. Vegetables"
          />
        </div>
      </Modal>

      <Modal
        title={editingItem ? 'Edit Item' : 'Add Item'}
        isOpen={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        footer={
          <>
            <button className="ghost" onClick={() => setItemModalOpen(false)}>
              Cancel
            </button>
            <button className="primary" onClick={handleSaveItem}>
              Save
            </button>
          </>
        }
      >
        <div className="field">
          <label>Item Name</label>
          <input
            value={itemName}
            onChange={(event) => setItemName(event.target.value)}
            placeholder="e.g. Tomato"
          />
        </div>
        <div className="field">
          <label>Measurement Type</label>
          <select
            value={itemMeasurementType}
            onChange={(event) => {
              const nextType = event.target.value as MeasurementType
              setItemMeasurementType(nextType)
              setItemDefaultUnit(data.unitConfig[nextType].baseUnit)
            }}
          >
            {Object.entries(measurementTypeLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Default Unit</label>
          <select
            value={itemDefaultUnit}
            onChange={(event) => setItemDefaultUnit(event.target.value)}
          >
            {getUnitOptions(data.unitConfig, itemMeasurementType).map((unit) => (
              <option key={unit} value={unit}>
                {unit}
              </option>
            ))}
          </select>
        </div>
      </Modal>

      <Modal
        title="Select Items"
        isOpen={manualAddOpen}
        onClose={() => setManualAddOpen(false)}
        footer={
          <>
            <button className="ghost" onClick={() => setManualAddOpen(false)}>
              Cancel
            </button>
            <button className="primary" onClick={handleManualAdd}>
              Add Selected
            </button>
          </>
        }
      >
        <div className="field">
          <label>Search</label>
          <input
            value={manualSearch}
            onChange={(event) => setManualSearch(event.target.value)}
            placeholder="Search items"
          />
        </div>
        <div className="field">
          <label>Add Custom Item</label>
          <input
            value={manualCustomName}
            onChange={(event) => setManualCustomName(event.target.value)}
            placeholder="Type new item name"
          />
        </div>
        <div className="grid two">
          <div className="field">
            <label>Measurement Type</label>
            <select
              value={manualCustomType}
              onChange={(event) => {
                const nextType = event.target.value as MeasurementType
                setManualCustomType(nextType)
                setManualCustomUnit(data.unitConfig[nextType].baseUnit)
              }}
            >
              {Object.entries(measurementTypeLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Unit</label>
            <select
              value={manualCustomUnit}
              onChange={(event) => setManualCustomUnit(event.target.value)}
            >
              {getUnitOptions(data.unitConfig, manualCustomType).map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="item-list">
          {allItems
            .filter((item) =>
              item.name.toLowerCase().includes(manualSearch.toLowerCase()),
            )
            .map((item) => (
              <label key={`${item.id}-${item.name}`} className="checkbox-row">
                <input
                  type="checkbox"
                  checked={manualSelection[item.id] ?? false}
                  onChange={(event) =>
                    setManualSelection((prev) => ({
                      ...prev,
                      [item.id]: event.target.checked,
                    }))
                  }
                />
                <span>
                  {item.name} <span className="muted">({item.measurementType})</span>
                </span>
              </label>
            ))}
        </div>
      </Modal>

      <Modal
        title="Delete Order"
        isOpen={deleteOrderId !== null}
        onClose={() => setDeleteOrderId(null)}
        footer={
          <>
            <button className="ghost" onClick={() => setDeleteOrderId(null)}>
              Cancel
            </button>
            <button className="ghost danger" onClick={confirmDeleteOrder}>
              Delete Order
            </button>
          </>
        }
      >
        <p className="danger-text">
          Are you sure you want to delete this order? This cannot be undone.
        </p>
      </Modal>
    </div>
  )
}

const prevOrderValue = (data: AppData) =>
  data.categories.reduce((max, category) => Math.max(max, category.order), 0) + 1
