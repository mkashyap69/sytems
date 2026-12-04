data "google_project" "this" {
  project_id = var.project_id
}

locals {
  hosting_site_id = var.hosting_site_id != "" ? var.hosting_site_id : "${var.project_id}-app"
  web_origin      = "https://${local.hosting_site_id}.web.app"
  allowed_origin  = var.allowed_origin != "" ? var.allowed_origin : local.web_origin

  api_service_name = "stackopolis-api"
  migrate_job_name = "stackopolis-migrate"

  # Cloud Run's stable service URL. It is built from the project NUMBER, so we can compute it
  # up front. That lets the service know its own URL (JOB_AUDIENCE) without a circular reference.
  api_url = "https://${local.api_service_name}-${data.google_project.this.number}.${var.region}.run.app"
}
