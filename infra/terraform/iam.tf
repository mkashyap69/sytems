# Service accounts are identities for programs. Each gets only the permissions it needs.

# --- api: the identity the Cloud Run service and the migrate job run as ---
resource "google_service_account" "api" {
  account_id   = "stackopolis-api"
  display_name = "Stackopolis API (Cloud Run runtime)"
  depends_on   = [google_project_service.apis]
}

# Open connections to Cloud SQL through the connector.
resource "google_project_iam_member" "api_cloudsql" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.api.email}"
}

# firebase-admin: checking an ID token needs no permission (it uses Google's public keys).
# Deleting a user (account deletion) does. roles/firebaseauth.admin is the narrowest role that can.
resource "google_project_iam_member" "api_firebase_auth" {
  project = var.project_id
  role    = "roles/firebaseauth.admin"
  member  = "serviceAccount:${google_service_account.api.email}"
}

# Read exactly four secrets, nothing else. Granting access to an empty secret is harmless;
# whether it is mounted is decided separately by var.enabled_optional_secrets.
locals {
  api_readable_secrets = merge(
    { "db-password" = google_secret_manager_secret.db_password.secret_id },
    { for k, s in google_secret_manager_secret.optional : k => s.secret_id },
  )
}

resource "google_secret_manager_secret_iam_member" "api_reads" {
  for_each = local.api_readable_secrets

  secret_id = each.value
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api.email}"
}

# --- scheduler: the identity Cloud Scheduler signs its call with ---
resource "google_service_account" "scheduler" {
  account_id   = "stackopolis-scheduler"
  display_name = "Stackopolis Cloud Scheduler caller"
  depends_on   = [google_project_service.apis]
}

resource "google_cloud_run_v2_service_iam_member" "scheduler_invoker" {
  name     = google_cloud_run_v2_service.api.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.scheduler.email}"
}

# --- deployer: the identity GitHub Actions uses (via Workload Identity Federation) ---
resource "google_service_account" "deployer" {
  account_id   = "stackopolis-deployer"
  display_name = "Stackopolis deployer (GitHub Actions)"
  depends_on   = [google_project_service.apis]
}

# Push images, to this one repository only.
resource "google_artifact_registry_repository_iam_member" "deployer_push" {
  repository = google_artifact_registry_repository.images.name
  location   = var.region
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.deployer.email}"
}

# Deploy the service and update/run the migrate job, on those two resources only.
resource "google_cloud_run_v2_service_iam_member" "deployer_service" {
  name     = google_cloud_run_v2_service.api.name
  location = var.region
  role     = "roles/run.developer"
  member   = "serviceAccount:${google_service_account.deployer.email}"
}

resource "google_cloud_run_v2_job_iam_member" "deployer_job" {
  name     = google_cloud_run_v2_job.migrate.name
  location = var.region
  role     = "roles/run.developer"
  member   = "serviceAccount:${google_service_account.deployer.email}"
}

# Deploying a revision that runs "as" the api account requires permission to act as it.
resource "google_service_account_iam_member" "deployer_acts_as_api" {
  service_account_id = google_service_account.api.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

# Publish the web app. The migrate job runs as the api account, so the deployer needs no Cloud SQL role.
resource "google_project_iam_member" "deployer_hosting" {
  project = var.project_id
  role    = "roles/firebasehosting.admin"
  member  = "serviceAccount:${google_service_account.deployer.email}"
}

# Lets the Firebase CLI make API calls billed to this project.
resource "google_project_iam_member" "deployer_usage" {
  project = var.project_id
  role    = "roles/serviceusage.serviceUsageConsumer"
  member  = "serviceAccount:${google_service_account.deployer.email}"
}
