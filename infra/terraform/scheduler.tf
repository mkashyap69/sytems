# Cloud Scheduler is managed cron. Once a week it calls the API; the API ends the league week.
resource "google_cloud_scheduler_job" "league_weekly" {
  name        = "stackopolis-league-weekly"
  region      = var.region
  description = "Close the weekly league and start the next one"
  schedule    = var.league_schedule
  time_zone   = "Etc/UTC"

  attempt_deadline = "180s"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "${local.api_url}/jobs/league-weekly"

    # Scheduler signs a Google ID token as the scheduler service account.
    # The server checks the audience (the service URL) and the email.
    oidc_token {
      service_account_email = google_service_account.scheduler.email
      audience              = local.api_url
    }
  }

  depends_on = [
    google_project_service.apis,
    google_cloud_run_v2_service_iam_member.scheduler_invoker,
  ]
}
