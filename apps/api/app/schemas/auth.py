from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=200)
    preferred_language: str = Field(default="en", max_length=8)


class LoginRequest(BaseModel):
    # Parents and staff use email. Children use the username their parent created.
    email: str = Field(min_length=3, max_length=255)
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    id: int
    # Stored school logins can use reserved domains such as .test.
    email: str
    username: str | None = None
    full_name: str
    preferred_language: str
    phone: str | None = None
    country_code: str | None = None
    avatar_url: str | None = None
    global_role: str
    memberships: list[dict] = []
    tutor_profile: dict | None = None
    # "school" = school-linked teacher only; "private" = freelancer TutorProfile only; null = neither / conflict
    teacher_kind: str | None = None
    account_conflict: bool = False
    account_kind: str | None = None
    active_journeys: list[str] = []
    entitlements: dict = {}
    has_parent_pin: bool = False

    model_config = {"from_attributes": True}


class OnboardingRequest(BaseModel):
    account_kind: str = Field(pattern="^(parent|adult_learner)$")
    starting_journey: str | None = Field(default=None, pattern="^(school|self_study|quran|tutor_student)$")
    active_journeys: list[str] | None = None


class ParentPinRequest(BaseModel):
    pin: str = Field(min_length=4, max_length=4)


class KidsLoginRequest(BaseModel):
    parent_email: str = Field(min_length=3, max_length=255)
    pin: str = Field(min_length=4, max_length=4)
    device_label: str = Field(default="Phone", max_length=120)


class KidsPinRequest(BaseModel):
    pin: str = Field(min_length=4, max_length=4)
