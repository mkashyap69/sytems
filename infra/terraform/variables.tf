variable "project_id" {
  description = "GCP project id (not the display name, not the number)."
  type        = string
}

variable "region" {
  description = "Region for Cloud Run, Cloud SQL, Artifact Registry and Scheduler. Keep them together to avoid cross-region traffic cost and latency."
  type        = string
  default     = "us-central1"
}

variable "github_repo" {
  description = "GitHub repository allowed to deploy, as owner/name (for example my-user/stackopolis)."
  type        = string
}

variable "github_branch" {
  description = "Only workflow runs on this branch may impersonate the deployer service account."
  type        = string
  default     = "main"
}

variable "image" {
  description = "Container image for the API. The default is Google's hello-world image so the first apply works before you have built anything; GitHub Actions replaces it on each deploy."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "max_instances" {
  description = "Upper limit on Cloud Run instances. This is your cost and database-connection safety brake."
  type        = number
  default     = 3
}

variable "db_tier" {
  description = "Cloud SQL machine size. db-f1-micro is the cheapest (shared CPU, 0.6 GB); db-g1-small is a bit roomier."
  type        = string
  default     = "db-f1-micro"
}

variable "db_disk_size_gb" {
  description = "Starting disk size in GB (it grows on its own, it never shrinks)."
  type        = number
  default     = 10
}

variable "deletion_protection" {
  description = "Block accidental deletion of the database and the Cloud Run resources. Set to false (and apply) before terraform destroy."
  type        = bool
  default     = true
}

variable "enabled_optional_secrets" {
  description = "Optional secrets to expose to Cloud Run as env vars. Add a name only AFTER you have stored a value in Secret Manager, otherwise the deploy fails. Allowed: ANTHROPIC_API_KEY, STRIPE_WEBHOOK_SECRET, REVENUECAT_WEBHOOK_SECRET."
  type        = list(string)
  default     = []

  validation {
    condition = alltrue([
      for s in var.enabled_optional_secrets :
      contains(["ANTHROPIC_API_KEY", "STRIPE_WEBHOOK_SECRET", "REVENUECAT_WEBHOOK_SECRET"], s)
    ])
    error_message = "Allowed values: ANTHROPIC_API_KEY, STRIPE_WEBHOOK_SECRET, REVENUECAT_WEBHOOK_SECRET."
  }
}

variable "hosting_site_id" {
  description = "Firebase Hosting site id; the site is served at https://<id>.web.app. Empty means \"<project_id>-app\". It must be globally unique."
  type        = string
  default     = ""
}

variable "allowed_origin" {
  description = "CORS origin the API accepts. Empty means the Hosting site URL. Use \"*\" only for experiments."
  type        = string
  default     = ""
}

variable "league_schedule" {
  description = "Cron schedule (UTC) for the weekly league job. Default: Mondays 12:30."
  type        = string
  default     = "30 12 * * 1"
}
