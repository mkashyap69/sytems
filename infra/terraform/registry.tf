# Artifact Registry: private storage for container images.
resource "google_artifact_registry_repository" "images" {
  repository_id = "stackopolis"
  location      = var.region
  format        = "DOCKER"
  description   = "Stackopolis container images"

  # Images cost storage. Keep the 10 newest, delete anything older than 30 days.
  # (A KEEP rule wins over a DELETE rule, so the newest 10 are always safe.)
  cleanup_policy_dry_run = false

  cleanup_policies {
    id     = "keep-recent"
    action = "KEEP"
    most_recent_versions {
      keep_count = 10
    }
  }

  cleanup_policies {
    id     = "delete-old"
    action = "DELETE"
    condition {
      older_than = "2592000s"
    }
  }

  depends_on = [google_project_service.apis]
}
