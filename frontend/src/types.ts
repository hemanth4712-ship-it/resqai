export type User = {
  id: number;
  email: string;
  full_name: string;
  role: "admin" | "operator" | "viewer";
};

export type Emergency = {
  id: number;
  title: string;
  disaster_type: string;
  location: string;
  latitude: number;
  longitude: number;
  affected_people: number;
  food_needed: number;
  water_needed: number;
  medicine_needed: number;
  details: string;
  priority: string;
  status: string;
  is_simulation: boolean;
  created_at: string;
};

export type Inventory = {
  id: number;
  category: string;
  quantity: number;
  low_stock_threshold: number;
};

export type Warehouse = {
  id: number;
  name: string;
  location: string;
  latitude: number;
  longitude: number;
  inventory: Inventory[];
};

export type Vehicle = {
  id: number;
  vehicle_code: string;
  vehicle_type: string;
  capacity_kg: number;
  location: string;
  latitude: number;
  longitude: number;
  status: string;
};

export type AgentResult = {
  name: string;
  status: string;
  output: string;
};

export type Analysis = {
  execution_id: number;
  status: string;
  priority: string;
  rationale: string;
  agents: AgentResult[];
  proposal: {
    ready_for_approval: boolean;
    warehouse_id: number | null;
    warehouse: string | null;
    vehicle_id: number | null;
    vehicle_code: string | null;
    allocations: Record<string, number>;
    route_note: string;
  };
  gemini_summary: string;
  provider: string;
};
