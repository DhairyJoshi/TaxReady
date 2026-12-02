import uuid

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models


class UserManager(BaseUserManager["User"]):
    """Custom manager using email as the unique login identifier."""

    def create_user(
        self,
        email: str,
        password: str | None = None,
        *,
        name: str = "",
        role: str = "CLIENT",
        **extra_fields,
    ) -> "User":
        if not email:
            raise ValueError("Users must have an email address.")
        normalized_email = self.normalize_email(email).lower()
        user = self.model(
            email=normalized_email,
            name=name.strip(),
            role=role,
            **extra_fields,
        )
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(
        self,
        email: str,
        password: str | None = None,
        *,
        name: str = "Admin",
        **extra_fields,
    ) -> "User":
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        return self.create_user(
            email=email,
            password=password,
            name=name,
            role=User.Role.PREPARER,
            **extra_fields,
        )


class User(AbstractBaseUser, PermissionsMixin):
    """Tax Preparer or Client portal user."""

    class Role(models.TextChoices):
        PREPARER = "PREPARER", "Preparer"
        CLIENT = "CLIENT", "Client"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=150)
    email = models.EmailField(unique=True)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.CLIENT)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["name"]

    class Meta:
        db_table = "users"
        ordering = ["name"]

    @property
    def password_hash(self) -> str:
        return self.password

    def __str__(self) -> str:
        return f"{self.name} <{self.email}> ({self.role})"
