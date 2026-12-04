# Secret Manager holds values the code needs but git must never see.

# The database password: Terraform generates it, stores it here, and Cloud Run reads it.
resource "google_secret_manager_secret" "db_password" {
  secret_id = "db-password"

  replication {
    auto {}
  }

  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "db_password" {
  secret      = google_secret_manager_secret.db_password.id
  secret_data = random_password.db.result
}

# Secrets YOU fill in by hand. Terraform creates only the empty container, so the real value
# never passes through Terraform state.
resource "google_secret_manager_secret" "optional" {
  for_each = toset(["anthropic-api-key", "stripe-webhook-secret", "revenuecat-webhook-secret"])

  secret_id = each.value

  replication {
    auto {}
  }

  depends_on = [google_project_service.apis]
}

locals {
  # env var name -> secret id, for the secrets the user has chosen to turn on.
  optional_secret_env = {
    ANTHROPIC_API_KEY         = "anthropic-api-key"
    STRIPE_WEBHOOK_SECRET     = "stripe-webhook-secret"
    REVENUECAT_WEBHOOK_SECRET = "revenuecat-webhook-secret"
  }
  enabled_optional_secrets = {
    for name, id in local.optional_secret_env : name => id
    if contains(var.enabled_optional_secrets, name)
  }
}
