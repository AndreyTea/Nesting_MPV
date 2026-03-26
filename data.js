// Demo dataset for sheet-metal nesting MVP
// Units: millimeters

window.demoData = {
  materials: [
    { id: "steel-s355-12", grade: "S355", thickness: 12, direction: "0°" },
    { id: "steel-s355-20", grade: "S355", thickness: 20, direction: "0°" }
  ],
  sheets: [
    {
      id: "sheet-001",
      materialId: "steel-s355-12",
      width: 3000,
      height: 1500,
      batch: "B2403-12",
      status: "available",
      leftover: false,
      location: "Склад А/стеллаж 3"
    },
    {
      id: "sheet-002",
      materialId: "steel-s355-12",
      width: 3000,
      height: 1500,
      batch: "B2403-12",
      status: "reserved",
      leftover: false,
      location: "Склад А/стеллаж 3"
    },
    {
      id: "sheet-003",
      materialId: "steel-s355-20",
      width: 2500,
      height: 1250,
      batch: "B2403-20",
      status: "leftover",
      leftover: true,
      location: "Цех плазмы/зона остатков"
    }
  ],
  orders: [
    {
      id: "order-TRX-104",
      customer: "UralEnergo",
      due: "2026-04-02",
      priority: "high",
      note: "Трансформатор 40 МВА"
    },
    {
      id: "order-TRX-105",
      customer: "VolgaGrid",
      due: "2026-04-18",
      priority: "medium",
      note: "Трансформатор 25 МВА"
    }
  ],
  parts: [
    {
      id: "p-sidewall",
      orderId: "order-TRX-104",
      name: "Стенка бака",
      qty: 2,
      materialId: "steel-s355-12",
      w: 1350,
      h: 1100,
      rotation: [0, 90],
      color: "#4B8DD9"
    },
    {
      id: "p-roof",
      orderId: "order-TRX-104",
      name: "Крыша бака",
      qty: 1,
      materialId: "steel-s355-12",
      w: 1900,
      h: 900,
      rotation: [0],
      color: "#3BC6B6"
    },
    {
      id: "p-rib",
      orderId: "order-TRX-104",
      name: "Ребро жёсткости",
      qty: 6,
      materialId: "steel-s355-12",
      w: 400,
      h: 300,
      rotation: [0, 90, 180],
      color: "#F6A13E"
    },
    {
      id: "p-mount",
      orderId: "order-TRX-105",
      name: "Кронштейн крепления",
      qty: 4,
      materialId: "steel-s355-20",
      w: 520,
      h: 420,
      rotation: [0, 90],
      color: "#A66CFF"
    }
  ],
  layouts: [
    {
      id: "layout-001",
      name: "Партия TRX-104 / лист 1",
      sheetId: "sheet-001",
      status: "draft",
      kerf: 2,
      gap: 6,
      createdBy: "tech_kuznetsov",
      placements: [
        { id: "pl-01", partId: "p-roof", x: 20, y: 20, rotation: 0 },
        { id: "pl-02", partId: "p-sidewall", x: 1900, y: 20, rotation: 90 },
        { id: "pl-03", partId: "p-rib", x: 20, y: 960, rotation: 0 },
        { id: "pl-04", partId: "p-rib", x: 460, y: 960, rotation: 0 },
        { id: "pl-05", partId: "p-rib", x: 900, y: 960, rotation: 0 }
      ]
    },
    {
      id: "layout-002",
      name: "Партия TRX-104 / лист 2",
      sheetId: "sheet-002",
      status: "final",
      kerf: 2,
      gap: 6,
      createdBy: "tech_kuznetsov",
      placements: [
        { id: "pl-10", partId: "p-sidewall", x: 40, y: 40, rotation: 0 },
        { id: "pl-11", partId: "p-rib", x: 40, y: 1200, rotation: 0 },
        { id: "pl-12", partId: "p-rib", x: 480, y: 1200, rotation: 0 },
        { id: "pl-13", partId: "p-rib", x: 920, y: 1200, rotation: 0 }
      ]
    },
    {
      id: "layout-003",
      name: "Остаток 20 мм / TRX-105",
      sheetId: "sheet-003",
      status: "draft",
      kerf: 2,
      gap: 6,
      createdBy: "tech_mironov",
      placements: [
        { id: "pl-16", partId: "p-mount", x: 20, y: 20, rotation: 0 },
        { id: "pl-17", partId: "p-mount", x: 580, y: 20, rotation: 0 },
        { id: "pl-18", partId: "p-mount", x: 1140, y: 20, rotation: 0 },
        { id: "pl-19", partId: "p-mount", x: 1700, y: 20, rotation: 0 }
      ]
    }
  ]
};
