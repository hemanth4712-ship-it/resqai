import json
import logging
import os
from pathlib import Path
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
import jwt
from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from . import models
from .agents import AGENT_NAMES, analyze, prioritize
from .database import DATABASE_URL, Base, SessionLocal, engine, get_db
from .schemas import (
    AnalyzeInput,
    AssistantInput,
    EmergencyInput,
    EmergencyUpdate,
    InventoryInput,
    LoginInput,
    RegisterInput,
    VehicleInput,
)
from .security import JWT_ALGORITHM, JWT_SECRET, create_access_token, hash_password, verify_password

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("resq")
bearer = HTTPBearer(auto_error=False)
Db = Annotated[Session, Depends(get_db)]


def _seed(db: Session) -> None:
    if not db.scalar(select(models.User.id).limit(1)) and os.getenv("APP_ENV", "development").lower() != "production":
        db.add_all(
            [
                models.User(
                    email="admin@resq.ai",
                    full_name="RESQ Administrator",
                    password_hash=hash_password("ResqAdmin!2026"),
                    role="admin",
                ),
                models.User(
                    email="operator@resq.ai",
                    full_name="RESQ Operator",
                    password_hash=hash_password("ResqOps!2026"),
                    role="operator",
                ),
            ]
        )
    if not db.scalar(select(models.User.id).limit(1)) and os.getenv("APP_ENV", "development").lower() == "production":
        admin_email = os.getenv("BOOTSTRAP_ADMIN_EMAIL", "").strip().lower()
        admin_password = os.getenv("BOOTSTRAP_ADMIN_PASSWORD", "")
        if bool(admin_email) != bool(admin_password):
            raise RuntimeError("Set both BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD, or leave both empty.")
        if admin_email:
            db.add(
                models.User(
                    email=admin_email,
                    full_name="RESQ Administrator",
                    password_hash=hash_password(admin_password),
                    role="admin",
                )
            )
    if not db.scalar(select(models.Warehouse.id).limit(1)):
        warehouses = [
            models.Warehouse(name="Central Relief Hub", location="Bengaluru Central", latitude=12.9716, longitude=77.5946),
            models.Warehouse(name="East Relief Hub", location="Whitefield", latitude=12.9698, longitude=77.7500),
            models.Warehouse(name="South Relief Hub", location="Electronic City", latitude=12.8399, longitude=77.6770),
        ]
        for warehouse in warehouses:
            for category, quantity in [("food", 450), ("water", 900), ("medicine", 220), ("blankets", 180), ("hygiene", 150)]:
                warehouse.inventory.append(
                    models.Inventory(category=category, quantity=quantity, low_stock_threshold=50)
                )
        db.add_all(warehouses)
    if not db.scalar(select(models.Vehicle.id).limit(1)):
        db.add_all(
            [
                models.Vehicle(vehicle_code="RESQ-01", vehicle_type="Relief truck", capacity_kg=3000, location="Bengaluru Central", latitude=12.9716, longitude=77.5946),
                models.Vehicle(vehicle_code="RESQ-02", vehicle_type="Medical van", capacity_kg=1200, location="Whitefield", latitude=12.9698, longitude=77.7500),
                models.Vehicle(vehicle_code="RESQ-03", vehicle_type="Utility vehicle", capacity_kg=800, location="Electronic City", latitude=12.8399, longitude=77.6770),
            ]
        )
    db.commit()


@asynccontextmanager
async def lifespan(_: FastAPI):
    production = os.getenv("APP_ENV", "development").lower() == "production"
    if production and len(os.getenv("JWT_SECRET_KEY", "")) < 32:
        raise RuntimeError("Production requires a JWT_SECRET_KEY of at least 32 characters.")
    if production and DATABASE_URL.startswith("sqlite"):
        raise RuntimeError("Production requires a persistent PostgreSQL DATABASE_URL.")
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        _seed(db)
    if not os.getenv("JWT_SECRET_KEY"):
        logger.warning("JWT_SECRET_KEY is not set; a temporary development secret is being used.")
    if not os.getenv("DATABASE_URL"):
        logger.warning("DATABASE_URL is not set; using local SQLite. Set it to connect to Supabase PostgreSQL.")
    yield


app = FastAPI(
    title="RESQ AI API",
    description="Human-approved emergency response coordination. All sample operations are simulated.",
    version="1.0.0",
    lifespan=lifespan,
)

origins = [origin.strip() for origin in os.getenv(
    "CORS_ORIGINS", "http://localhost:5173,http://localhost:3000"
).split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    db: Db,
) -> models.User:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Authentication required.")
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = int(payload["sub"])
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Invalid or expired access token.")
    user = db.get(models.User, user_id)
    if user is None:
        raise HTTPException(status_code=401, detail="User no longer exists.")
    return user


CurrentUser = Annotated[models.User, Depends(current_user)]
DEMO_USER_EMAIL = "demo@resq.ai"


def require_operator(user: CurrentUser) -> models.User:
    if user.role not in {"admin", "operator"}:
        raise HTTPException(status_code=403, detail="Admin or operator role required.")
    return user


Operator = Annotated[models.User, Depends(require_operator)]


def record_audit(db: Session, user: models.User, action: str, entity_type: str, entity_id: int | None = None):
    db.add(models.AuditLog(user_id=user.id, action=action, entity_type=entity_type, entity_id=entity_id))


def auth_response(user: models.User) -> dict[str, object]:
    return {
        "access_token": create_access_token(user.id, user.role),
        "token_type": "bearer",
        "user": {"id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role},
    }


def emergency_dict(item: models.Emergency) -> dict:
    return {
        "id": item.id,
        "title": item.title,
        "disaster_type": item.disaster_type,
        "location": item.location,
        "latitude": item.latitude,
        "longitude": item.longitude,
        "affected_people": item.affected_people,
        "food_needed": item.food_needed,
        "water_needed": item.water_needed,
        "medicine_needed": item.medicine_needed,
        "details": item.details,
        "priority": item.priority,
        "status": item.status,
        "is_simulation": item.is_simulation,
        "created_at": item.created_at,
    }


async def gemini_summary(prompt: str) -> str:
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key:
        return ""
    model_name = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            response = await client.post(
                endpoint,
                headers={"x-goog-api-key": key},
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"maxOutputTokens": 300},
                },
            )
    except httpx.RequestError as exc:
        logger.error("Gemini request could not be completed: %s", exc.__class__.__name__)
        raise HTTPException(status_code=502, detail="Gemini request failed. Check network and API configuration.")
    if response.is_error:
        logger.error("Gemini returned HTTP %s", response.status_code)
        raise HTTPException(status_code=502, detail=f"Gemini returned HTTP {response.status_code}. Check API key, model, and quota.")
    try:
        return response.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
    except (KeyError, IndexError, TypeError):
        raise HTTPException(status_code=502, detail="Gemini response did not contain generated text.")


@app.get("/api/health")
def health(db: Db):
    db.execute(select(1))
    return {"status": "healthy", "database": "connected", "mode": "simulation-first"}


@app.post("/api/v1/auth/register", status_code=201)
def register(payload: RegisterInput, db: Db):
    email = payload.email.strip().lower()
    if email == DEMO_USER_EMAIL:
        raise HTTPException(status_code=409, detail="This email is reserved for demo sessions.")
    if db.scalar(select(models.User.id).where(models.User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    user = models.User(email=email, full_name=payload.full_name.strip(), password_hash=hash_password(payload.password), role="viewer")
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    db.refresh(user)
    return {"id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role}


@app.post("/api/v1/auth/login")
def login(payload: LoginInput, db: Db):
    user = db.scalar(select(models.User).where(models.User.email == payload.email.strip().lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return auth_response(user)


@app.post("/api/v1/auth/demo")
def create_demo_session(db: Db):
    user = db.scalar(select(models.User).where(models.User.email == DEMO_USER_EMAIL))
    if user is None:
        user = models.User(
            email=DEMO_USER_EMAIL,
            full_name="RESQ Demo Viewer",
            password_hash=hash_password(os.urandom(32).hex()),
            role="viewer",
        )
        db.add(user)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            user = db.scalar(select(models.User).where(models.User.email == DEMO_USER_EMAIL))
            if user is None:
                raise HTTPException(status_code=503, detail="Unable to create the demo session.")
        else:
            db.refresh(user)
    if user.role != "viewer":
        logger.error("The reserved demo account does not have the viewer role.")
        raise HTTPException(status_code=503, detail="The demo session is unavailable.")
    return auth_response(user)


@app.get("/api/v1/auth/me")
def me(user: CurrentUser):
    return {"id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role}


@app.get("/api/v1/dashboard")
def dashboard(db: Db, _: CurrentUser):
    emergency_count = db.scalar(select(func.count(models.Emergency.id))) or 0
    active_count = db.scalar(select(func.count(models.Emergency.id)).where(models.Emergency.status.notin_(["resolved", "cancelled"]))) or 0
    pending_count = db.scalar(select(func.count(models.AgentExecution.id)).where(models.AgentExecution.status == "pending_approval")) or 0
    vehicle_count = db.scalar(select(func.count(models.Vehicle.id)).where(models.Vehicle.status == "available")) or 0
    delivery_count = db.scalar(select(func.count(models.Delivery.id)).where(models.Delivery.status == "delivered")) or 0
    stock_total = db.scalar(select(func.coalesce(func.sum(models.Inventory.quantity), 0))) or 0
    low_stock = db.scalar(select(func.count(models.Inventory.id)).where(models.Inventory.quantity <= models.Inventory.low_stock_threshold)) or 0
    emergencies = db.scalars(select(models.Emergency).order_by(models.Emergency.created_at.desc()).limit(6)).all()
    priority_counts = db.execute(select(models.Emergency.priority, func.count()).group_by(models.Emergency.priority)).all()
    category_counts = db.execute(select(models.Emergency.disaster_type, func.count()).group_by(models.Emergency.disaster_type)).all()
    recent = db.scalars(select(models.Notification).order_by(models.Notification.created_at.desc()).limit(5)).all()
    return {
        "metrics": {
            "total_emergencies": emergency_count,
            "active_incidents": active_count,
            "pending_approvals": pending_count,
            "available_supplies": stock_total,
            "available_vehicles": vehicle_count,
            "completed_deliveries": delivery_count,
            "critical_stock_alerts": low_stock,
        },
        "priority_distribution": [{"name": name.title(), "value": count} for name, count in priority_counts],
        "disaster_distribution": [{"name": name.title(), "value": count} for name, count in category_counts],
        "emergencies": [emergency_dict(item) for item in emergencies],
        "activity": [
            {"id": item.id, "message": item.message, "level": item.level, "created_at": item.created_at}
            for item in recent
        ],
    }


@app.get("/api/v1/emergencies")
def list_emergencies(
    db: Db,
    _: CurrentUser,
    search: str = Query(default="", max_length=120),
    status_filter: str = Query(default="", alias="status", max_length=30),
    priority: str = Query(default="", max_length=20),
):
    query = select(models.Emergency).order_by(models.Emergency.created_at.desc())
    if search:
        query = query.where(models.Emergency.title.ilike(f"%{search}%") | models.Emergency.location.ilike(f"%{search}%"))
    if status_filter:
        query = query.where(models.Emergency.status == status_filter)
    if priority:
        query = query.where(models.Emergency.priority == priority.lower())
    return [emergency_dict(item) for item in db.scalars(query).all()]


@app.post("/api/v1/emergencies", status_code=201)
def create_emergency(payload: EmergencyInput, db: Db, user: Operator):
    priority, _ = prioritize(payload.affected_people, payload.food_needed, payload.water_needed, payload.medicine_needed)
    emergency = models.Emergency(**payload.model_dump(), priority=priority)
    db.add(emergency)
    db.flush()
    record_audit(db, user, "emergency.created", "emergency", emergency.id)
    db.add(models.Notification(message=f"New {priority} priority incident: {emergency.title}", level=priority))
    db.commit()
    db.refresh(emergency)
    return emergency_dict(emergency)


@app.patch("/api/v1/emergencies/{emergency_id}")
def update_emergency(emergency_id: int, payload: EmergencyUpdate, db: Db, user: Operator):
    emergency = db.get(models.Emergency, emergency_id)
    if emergency is None:
        raise HTTPException(status_code=404, detail="Emergency not found.")
    changes = payload.model_dump(exclude_unset=True)
    if "status" in changes and changes["status"] not in {"open", "under_review", "approved", "in_progress", "resolved", "cancelled"}:
        raise HTTPException(status_code=422, detail="Unsupported emergency status.")
    if "priority" in changes and changes["priority"] not in {"critical", "high", "medium", "low"}:
        raise HTTPException(status_code=422, detail="Unsupported priority.")
    for key, value in changes.items():
        setattr(emergency, key, value)
    record_audit(db, user, "emergency.updated", "emergency", emergency.id)
    db.commit()
    db.refresh(emergency)
    return emergency_dict(emergency)


@app.delete("/api/v1/emergencies/{emergency_id}", status_code=204)
def delete_emergency(emergency_id: int, db: Db, user: CurrentUser):
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin role required to delete an emergency.")
    emergency = db.get(models.Emergency, emergency_id)
    if emergency is None:
        raise HTTPException(status_code=404, detail="Emergency not found.")
    if db.scalar(select(models.Delivery.id).where(models.Delivery.emergency_id == emergency_id)):
        raise HTTPException(status_code=409, detail="An emergency with a delivery record cannot be deleted.")
    record_audit(db, user, "emergency.deleted", "emergency", emergency.id)
    db.delete(emergency)
    db.commit()


@app.get("/api/v1/warehouses")
def list_warehouses(db: Db, _: CurrentUser):
    warehouses = db.scalars(select(models.Warehouse).options(selectinload(models.Warehouse.inventory)).order_by(models.Warehouse.id)).all()
    return [
        {
            "id": warehouse.id,
            "name": warehouse.name,
            "location": warehouse.location,
            "latitude": warehouse.latitude,
            "longitude": warehouse.longitude,
            "inventory": [
                {"id": item.id, "category": item.category, "quantity": item.quantity, "low_stock_threshold": item.low_stock_threshold}
                for item in warehouse.inventory
            ],
        }
        for warehouse in warehouses
    ]


@app.put("/api/v1/warehouses/{warehouse_id}/inventory/{category}")
def update_inventory(warehouse_id: int, category: str, payload: InventoryInput, db: Db, user: Operator):
    warehouse = db.get(models.Warehouse, warehouse_id)
    if warehouse is None:
        raise HTTPException(status_code=404, detail="Warehouse not found.")
    normalized_category = category.strip().lower()
    item = db.scalar(select(models.Inventory).where(
        models.Inventory.warehouse_id == warehouse_id,
        models.Inventory.category == normalized_category,
    ))
    if item is None:
        item = models.Inventory(warehouse_id=warehouse_id, category=normalized_category, **payload.model_dump())
        db.add(item)
    else:
        item.quantity = payload.quantity
        item.low_stock_threshold = payload.low_stock_threshold
    record_audit(db, user, "inventory.updated", "warehouse", warehouse_id)
    if item.quantity <= item.low_stock_threshold:
        db.add(models.Notification(message=f"Low stock: {normalized_category} at {warehouse.name}", level="warning"))
    db.commit()
    db.refresh(item)
    return {"id": item.id, "warehouse_id": item.warehouse_id, "category": item.category, "quantity": item.quantity, "low_stock_threshold": item.low_stock_threshold}


@app.get("/api/v1/vehicles")
def list_vehicles(db: Db, _: CurrentUser):
    vehicles = db.scalars(select(models.Vehicle).order_by(models.Vehicle.id)).all()
    return [
        {
            "id": item.id, "vehicle_code": item.vehicle_code, "vehicle_type": item.vehicle_type,
            "capacity_kg": item.capacity_kg, "location": item.location, "latitude": item.latitude,
            "longitude": item.longitude, "status": item.status,
        }
        for item in vehicles
    ]


@app.post("/api/v1/vehicles", status_code=201)
def create_vehicle(payload: VehicleInput, db: Db, user: Operator):
    vehicle = models.Vehicle(**payload.model_dump())
    db.add(vehicle)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Vehicle code already exists.")
    record_audit(db, user, "vehicle.created", "vehicle", vehicle.id)
    db.commit()
    db.refresh(vehicle)
    return {"id": vehicle.id, "vehicle_code": vehicle.vehicle_code, "vehicle_type": vehicle.vehicle_type, "capacity_kg": vehicle.capacity_kg, "location": vehicle.location, "latitude": vehicle.latitude, "longitude": vehicle.longitude, "status": vehicle.status}


@app.get("/api/v1/agents")
def list_agents(db: Db, _: CurrentUser):
    latest = db.scalars(select(models.AgentExecution).order_by(models.AgentExecution.created_at.desc()).limit(1)).first()
    outputs = {item["name"]: item for item in (latest.result.get("agents", []) if latest else [])}
    return [
        {
            "name": name,
            "status": outputs.get(name, {}).get("status", "idle"),
            "output": outputs.get(name, {}).get("output", "Ready for an operator-triggered analysis."),
            "last_activity": latest.created_at if latest and outputs.get(name) else None,
        }
        for name in AGENT_NAMES
    ]


@app.post("/api/v1/agents/analyze")
async def analyze_emergency(payload: AnalyzeInput, db: Db, user: Operator):
    emergency = db.get(models.Emergency, payload.emergency_id)
    if emergency is None:
        raise HTTPException(status_code=404, detail="Emergency not found.")
    warehouses = db.scalars(select(models.Warehouse).options(selectinload(models.Warehouse.inventory)).order_by(models.Warehouse.id)).all()
    all_inventory = db.scalars(select(models.Inventory)).all()
    vehicles = db.scalars(select(models.Vehicle).order_by(models.Vehicle.id)).all()
    result = analyze(emergency, warehouses, all_inventory, vehicles)
    result["gemini_summary"] = ""
    if os.getenv("GEMINI_API_KEY", "").strip():
        result["gemini_summary"] = await gemini_summary(
            "You are the RESQ AI central planning assistant. Using only this structured simulation result, "
            "write a concise operational summary. Do not claim real-time weather, safe routes, or execute actions. "
            "Human approval is required. Data: " + json.dumps(result, ensure_ascii=True)
        )
        result["provider"] = "deterministic+gemini"
    emergency.priority = result["priority"]
    emergency.status = "under_review"
    execution = models.AgentExecution(
        emergency_id=emergency.id,
        status="pending_approval" if result["proposal"]["ready_for_approval"] else "needs_review",
        result=result,
    )
    db.add(execution)
    record_audit(db, user, "agents.analysis_run", "emergency", emergency.id)
    db.add(models.Notification(message=f"AI analysis ready for review: {emergency.title}", level="info"))
    db.commit()
    db.refresh(execution)
    return {"execution_id": execution.id, "status": execution.status, **result}


@app.get("/api/v1/deliveries")
def list_deliveries(db: Db, _: CurrentUser):
    deliveries = db.scalars(select(models.Delivery).order_by(models.Delivery.created_at.desc())).all()
    return [
        {
            "id": item.id, "emergency_id": item.emergency_id, "vehicle_id": item.vehicle_id,
            "warehouse_id": item.warehouse_id, "status": item.status, "allocations": item.allocations,
            "route_note": item.route_note, "is_simulation": item.is_simulation, "created_at": item.created_at,
        }
        for item in deliveries
    ]


@app.post("/api/v1/agents/executions/{execution_id}/approve")
def approve_execution(execution_id: int, db: Db, user: Operator):
    execution = db.scalar(select(models.AgentExecution).where(models.AgentExecution.id == execution_id).with_for_update())
    if execution is None:
        raise HTTPException(status_code=404, detail="Analysis execution not found.")
    if execution.status != "pending_approval":
        raise HTTPException(status_code=409, detail="This execution is not awaiting approval.")
    emergency = db.get(models.Emergency, execution.emergency_id)
    if emergency is None:
        raise HTTPException(status_code=409, detail="The associated emergency no longer exists.")
    proposal = execution.result.get("proposal", {})
    if not proposal.get("ready_for_approval"):
        raise HTTPException(status_code=409, detail="The plan is incomplete and cannot be approved.")
    warehouse_id = proposal.get("warehouse_id")
    vehicle_id = proposal.get("vehicle_id")
    for category, amount in proposal.get("allocations", {}).items():
        if amount <= 0:
            continue
        updated = db.execute(
            update(models.Inventory)
            .where(
                models.Inventory.warehouse_id == warehouse_id,
                models.Inventory.category == category,
                models.Inventory.quantity >= amount,
            )
            .values(quantity=models.Inventory.quantity - amount)
        )
        if updated.rowcount != 1:
            db.rollback()
            execution = db.get(models.AgentExecution, execution_id)
            if execution:
                execution.status = "needs_review"
                db.commit()
            raise HTTPException(status_code=409, detail=f"Insufficient {category} stock; rerun analysis.")
    updated_vehicle = db.execute(
        update(models.Vehicle)
        .where(models.Vehicle.id == vehicle_id, models.Vehicle.status == "available")
        .values(status="assigned")
    )
    if updated_vehicle.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=409, detail="The proposed vehicle is no longer available; rerun analysis.")
    delivery = models.Delivery(
        emergency_id=emergency.id,
        vehicle_id=vehicle_id,
        warehouse_id=warehouse_id,
        status="approved",
        allocations=proposal.get("allocations", {}),
        route_note=proposal.get("route_note", ""),
        is_simulation=emergency.is_simulation,
    )
    db.add(delivery)
    emergency.status = "approved"
    execution.status = "approved"
    record_audit(db, user, "delivery.approved", "delivery", emergency.id)
    db.add(models.Notification(message=f"Plan approved for {emergency.title}; simulated delivery created.", level="success"))
    db.commit()
    db.refresh(delivery)
    return {"delivery_id": delivery.id, "status": delivery.status, "allocations": delivery.allocations}


@app.post("/api/v1/simulation/start")
def start_simulation(db: Db, user: Operator):
    active = db.scalar(select(models.Emergency.id).where(models.Emergency.is_simulation.is_(True), models.Emergency.status.notin_(["resolved", "cancelled"])).limit(1))
    if active:
        raise HTTPException(status_code=409, detail="A simulation is already active. Reset it before starting another.")
    scenarios = [
        EmergencyInput(title="River Ward Flood Response", disaster_type="flood", location="Bengaluru Central", latitude=12.9716, longitude=77.5946, affected_people=850, food_needed=120, water_needed=240, medicine_needed=40, details="Simulated flood scenario A."),
        EmergencyInput(title="East District Earthquake Relief", disaster_type="earthquake", location="Whitefield", latitude=12.9698, longitude=77.7500, affected_people=420, food_needed=90, water_needed=150, medicine_needed=55, details="Simulated earthquake scenario B."),
        EmergencyInput(title="South Corridor Cyclone Support", disaster_type="cyclone", location="Electronic City", latitude=12.8399, longitude=77.6770, affected_people=1200, food_needed=200, water_needed=350, medicine_needed=70, details="Simulated cyclone scenario C."),
    ]
    created = []
    for payload in scenarios:
        priority, _ = prioritize(payload.affected_people, payload.food_needed, payload.water_needed, payload.medicine_needed)
        item = models.Emergency(**payload.model_dump(), priority=priority, is_simulation=True)
        db.add(item)
        created.append(item)
    db.flush()
    record_audit(db, user, "simulation.started", "simulation")
    db.add(models.Notification(message="Disaster simulation started. All incidents and movement are simulated.", level="warning"))
    db.commit()
    return {"status": "running", "created": [emergency_dict(item) for item in created]}


@app.post("/api/v1/simulation/step")
def simulation_step(db: Db, user: Operator):
    delivery = db.scalar(select(models.Delivery).where(models.Delivery.is_simulation.is_(True), models.Delivery.status.in_(["approved", "in_transit"])).order_by(models.Delivery.id).with_for_update())
    if delivery is None:
        raise HTTPException(status_code=409, detail="No approved simulated delivery is ready for the next step.")
    emergency = db.get(models.Emergency, delivery.emergency_id)
    vehicle = db.get(models.Vehicle, delivery.vehicle_id)
    if delivery.status == "approved":
        delivery.status = "in_transit"
        emergency.status = "in_progress"
    else:
        delivery.status = "delivered"
        emergency.status = "resolved"
        if vehicle:
            vehicle.status = "available"
    record_audit(db, user, "simulation.delivery_step", "delivery", delivery.id)
    db.add(models.Notification(message=f"Simulated delivery {delivery.id}: {delivery.status.replace('_', ' ')}.", level="info"))
    db.commit()
    return {"delivery_id": delivery.id, "status": delivery.status, "emergency_status": emergency.status}


@app.post("/api/v1/simulation/reset")
def reset_simulation(db: Db, user: Operator):
    deliveries = db.scalars(select(models.Delivery).where(models.Delivery.is_simulation.is_(True))).all()
    for delivery in deliveries:
        for category, amount in delivery.allocations.items():
            item = db.scalar(select(models.Inventory).where(
                models.Inventory.warehouse_id == delivery.warehouse_id,
                models.Inventory.category == category,
            ))
            if item:
                item.quantity += amount
        vehicle = db.get(models.Vehicle, delivery.vehicle_id)
        if vehicle:
            vehicle.status = "available"
        db.delete(delivery)
    emergency_ids = select(models.Emergency.id).where(models.Emergency.is_simulation.is_(True))
    db.query(models.AgentExecution).filter(models.AgentExecution.emergency_id.in_(emergency_ids)).delete(synchronize_session=False)
    db.query(models.Emergency).filter(models.Emergency.is_simulation.is_(True)).delete(synchronize_session=False)
    record_audit(db, user, "simulation.reset", "simulation")
    db.add(models.Notification(message="Simulation reset. Simulated stock allocations were restored.", level="info"))
    db.commit()
    return {"status": "reset"}


@app.get("/api/v1/notifications")
def list_notifications(db: Db, _: CurrentUser):
    return [
        {"id": item.id, "message": item.message, "level": item.level, "is_read": item.is_read, "created_at": item.created_at}
        for item in db.scalars(select(models.Notification).order_by(models.Notification.created_at.desc()).limit(100)).all()
    ]


@app.post("/api/v1/assistant")
async def assistant(payload: AssistantInput, db: Db, _: CurrentUser):
    warehouses = db.scalars(select(models.Warehouse).options(selectinload(models.Warehouse.inventory))).all()
    emergencies = db.scalars(select(models.Emergency).order_by(models.Emergency.created_at.desc()).limit(20)).all()
    vehicles = db.scalars(select(models.Vehicle)).all()
    deliveries = db.scalars(select(models.Delivery).order_by(models.Delivery.created_at.desc()).limit(20)).all()
    facts = {
        "open_emergencies": [
            {"title": item.title, "priority": item.priority, "status": item.status, "simulation": item.is_simulation}
            for item in emergencies if item.status not in {"resolved", "cancelled"}
        ],
        "warehouse_stock": [
            {"warehouse": warehouse.name, "category": item.category, "quantity": item.quantity}
            for warehouse in warehouses for item in warehouse.inventory
        ],
        "available_vehicles": [
            {"vehicle_code": item.vehicle_code, "type": item.vehicle_type, "status": item.status}
            for item in vehicles
        ],
        "deliveries": [{"id": item.id, "status": item.status, "simulation": item.is_simulation} for item in deliveries],
    }
    if not os.getenv("GEMINI_API_KEY", "").strip():
        return {"answer": "Gemini is not configured. Here are the current database facts: " + json.dumps(facts, ensure_ascii=True), "provider": "database"}
    answer = await gemini_summary(
        "Answer the user using only the supplied JSON database facts. If the facts do not contain the answer, say so. "
        "Do not invent counts, inventory, locations, routes, or status. Mention when data is simulated. "
        f"Facts: {json.dumps(facts, ensure_ascii=True)}\nQuestion: {payload.message}"
    )
    return {"answer": answer, "provider": "gemini-grounded"}


@app.get("/api/v1/reports/summary.csv")
def export_csv(db: Db, _: CurrentUser):
    emergencies = db.scalars(select(models.Emergency).order_by(models.Emergency.created_at.desc())).all()
    headers = "id,title,disaster_type,location,priority,status,affected_people,is_simulation"
    rows = [headers]
    for item in emergencies:
        cells = [str(item.id), item.title, item.disaster_type, item.location, item.priority, item.status, str(item.affected_people), str(item.is_simulation)]
        rows.append(",".join('"' + cell.replace('"', '""') + '"' for cell in cells))
    from fastapi.responses import PlainTextResponse
    return PlainTextResponse("\n".join(rows), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=resq-summary.csv"})


@app.get("/api/v1/audit")
def list_audit(db: Db, user: CurrentUser):
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin role required.")
    entries = db.scalars(select(models.AuditLog).order_by(models.AuditLog.created_at.desc()).limit(100)).all()
    return [{"id": item.id, "user_id": item.user_id, "action": item.action, "entity_type": item.entity_type, "entity_id": item.entity_id, "created_at": item.created_at} for item in entries]


FRONTEND_DIST = Path(
    os.getenv("FRONTEND_DIST", Path(__file__).resolve().parents[2] / "frontend" / "dist")
).resolve()


@app.get("/{frontend_path:path}", include_in_schema=False)
def serve_frontend(frontend_path: str):
    if frontend_path == "api" or frontend_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found.")
    if not FRONTEND_DIST.is_dir():
        raise HTTPException(status_code=404, detail="Frontend build is not available.")

    frontend_root = FRONTEND_DIST.resolve()
    requested_file = (frontend_root / frontend_path).resolve()
    if requested_file != frontend_root and frontend_root not in requested_file.parents:
        raise HTTPException(status_code=404, detail="Frontend file not found.")
    if requested_file.is_file():
        return FileResponse(requested_file)
    return FileResponse(frontend_root / "index.html")
