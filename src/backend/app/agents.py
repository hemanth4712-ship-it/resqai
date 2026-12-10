from typing import Any


AGENT_NAMES = [
    "Weather Intelligence",
    "Emergency Analysis",
    "Resource Management",
    "Vehicle Management",
    "Route Intelligence",
    "Supply Chain Coordination",
    "Central Orchestrator",
]


def prioritize(people: int, food: int, water: int, medicine: int) -> tuple[str, str]:
    score = min(people / 500, 4) + (1.5 if medicine > 0 else 0) + (1.2 if water > 0 else 0)
    if score >= 4:
        priority = "critical"
    elif score >= 2.5:
        priority = "high"
    elif score >= 1:
        priority = "medium"
    else:
        priority = "low"
    reason = f"{people:,} people affected; requested {food} food, {water} water, and {medicine} medical units."
    return priority, reason


def analyze(emergency: Any, warehouses: list[Any], inventory: list[Any], vehicles: list[Any]) -> dict:
    priority, rationale = prioritize(
        emergency.affected_people,
        emergency.food_needed,
        emergency.water_needed,
        emergency.medicine_needed,
    )
    requirements = {
        "food": emergency.food_needed,
        "water": emergency.water_needed,
        "medicine": emergency.medicine_needed,
    }

    candidate = None
    for warehouse in warehouses:
        stock = {
            item.category: item.quantity
            for item in warehouse.inventory
        }
        if all(stock.get(category, 0) >= qty for category, qty in requirements.items()):
            candidate = {"warehouse_id": warehouse.id, "warehouse": warehouse.name, "allocations": requirements}
            break

    required_capacity = emergency.food_needed + emergency.water_needed + emergency.medicine_needed
    vehicle = next((v for v in vehicles if v.status == "available" and v.capacity_kg >= required_capacity), None)
    can_propose = candidate is not None and vehicle is not None
    resource_result = "Sufficient stock identified." if candidate else "No single warehouse currently meets the full requested stock."
    vehicle_result = (
        f"{vehicle.vehicle_code} has capacity for the proposed load."
        if vehicle else f"No available vehicle has the estimated {required_capacity} kg capacity."
    )

    agents = [
        {"name": AGENT_NAMES[0], "status": "complete", "output": "Weather provider is not configured; no live weather risk is asserted."},
        {"name": AGENT_NAMES[1], "status": "complete", "output": f"{priority.title()} priority. {rationale}"},
        {"name": AGENT_NAMES[2], "status": "complete", "output": resource_result},
        {"name": AGENT_NAMES[3], "status": "complete", "output": vehicle_result},
        {"name": AGENT_NAMES[4], "status": "complete", "output": "Route is simulated; safety and live road conditions are unverified."},
        {"name": AGENT_NAMES[5], "status": "complete", "output": "Delivery proposal assembled from current inventory and vehicle records." if can_propose else "Plan needs operator review because stock or vehicle capacity is unavailable."},
        {"name": AGENT_NAMES[6], "status": "complete", "output": "Human approval is required before any simulated allocation or dispatch."},
    ]
    return {
        "priority": priority,
        "rationale": rationale,
        "agents": agents,
        "proposal": {
            "ready_for_approval": can_propose,
            "warehouse_id": candidate["warehouse_id"] if candidate else None,
            "warehouse": candidate["warehouse"] if candidate else None,
            "vehicle_id": vehicle.id if can_propose else None,
            "vehicle_code": vehicle.vehicle_code if can_propose else None,
            "allocations": requirements if can_propose else {},
            "route_note": "Simulated route only. No live traffic, road closure, or safety data was verified.",
        },
        "provider": "deterministic",
    }
