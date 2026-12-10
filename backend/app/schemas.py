from pydantic import BaseModel, ConfigDict, Field


class LoginInput(BaseModel):
    email: str
    password: str


class RegisterInput(BaseModel):
    email: str
    password: str = Field(min_length=10)
    full_name: str = Field(min_length=2, max_length=120)


class EmergencyInput(BaseModel):
    title: str = Field(min_length=3, max_length=180)
    disaster_type: str
    location: str = Field(min_length=2, max_length=180)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    affected_people: int = Field(ge=0, le=10_000_000)
    food_needed: int = Field(default=0, ge=0)
    water_needed: int = Field(default=0, ge=0)
    medicine_needed: int = Field(default=0, ge=0)
    details: str = Field(default="", max_length=5000)


class EmergencyUpdate(BaseModel):
    status: str | None = None
    priority: str | None = None
    details: str | None = Field(default=None, max_length=5000)


class VehicleInput(BaseModel):
    vehicle_code: str = Field(min_length=2, max_length=40)
    vehicle_type: str = Field(min_length=2, max_length=60)
    capacity_kg: int = Field(gt=0, le=100_000)
    location: str
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class InventoryInput(BaseModel):
    quantity: int = Field(ge=0, le=10_000_000)
    low_stock_threshold: int = Field(default=10, ge=0)


class AnalyzeInput(BaseModel):
    emergency_id: int


class AssistantInput(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)
