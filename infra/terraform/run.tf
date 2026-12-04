locals {
  # Plain (non-secret) settings shared by the service and the migrate job.
  db_env = {
    DB_HOST             = "/cloudsql/${google_sql_database_instance.main.connection_name}"
    DB_NAME             = google_sql_database.app.name
    DB_USER             = google_sql_user.api.name
    FIREBASE_PROJECT_ID = var.project_id
  }

  service_env = merge(local.db_env, {
    ALLOWED_ORIGIN     = local.allowed_origin
    JOB_AUDIENCE       = local.api_url
    SCHEDULER_SA_EMAIL = google_service_account.scheduler.email
  })
}

# --- The API service ---
resource "google_cloud_run_v2_service" "api" {
  name     = local.api_service_name
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  deletion_protection = var.deletion_protection

  template {
    service_account = google_service_account.api.email

    scaling {
      min_instance_count = 0 # scale to zero: no traffic, no compute bill (first request is slower)
      max_instance_count = var.max_instances
    }

    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.main.connection_name]
      }
    }

    containers {
      image = var.image

      ports {
        container_port = 8080
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle = true # only bill CPU while handling a request
      }

      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }

      dynamic "env" {
        for_each = local.service_env
        content {
          name  = env.key
          value = env.value
        }
      }

      env {
        name = "DB_PASSWORD"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.db_password.secret_id
            version = "latest"
          }
        }
      }

      dynamic "env" {
        for_each = local.enabled_optional_secrets
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.optional[env.value].secret_id
              version = "latest"
            }
          }
        }
      }

      startup_probe {
        http_get {
          path = "/healthz"
        }
        period_seconds    = 5
        failure_threshold = 6
      }
    }
  }

  # GitHub Actions deploys new images with gcloud. Without this, the next terraform apply
  # would roll the service back to var.image.
  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      client,
      client_version,
    ]
  }

  depends_on = [
    google_secret_manager_secret_version.db_password,
    google_secret_manager_secret_iam_member.api_reads,
    google_project_iam_member.api_cloudsql,
  ]
}

# The app (a browser or phone) calls this service directly, so Cloud Run itself must accept
# anonymous requests. Real protection is in the code: every route except /healthz checks a
# Firebase ID token, and /jobs/* checks Google's OIDC token from Cloud Scheduler.
# If your organization blocks allUsers (domain restricted sharing), see Troubleshooting.
resource "google_cloud_run_v2_service_iam_member" "public" {
  name     = google_cloud_run_v2_service.api.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# --- The migration job: same image, different command, runs once per deploy ---
resource "google_cloud_run_v2_job" "migrate" {
  name     = local.migrate_job_name
  location = var.region

  deletion_protection = var.deletion_protection

  template {
    template {
      service_account = google_service_account.api.email
      max_retries     = 0 # a failed migration should stop and be looked at, not repeat
      timeout         = "600s"

      volumes {
        name = "cloudsql"
        cloud_sql_instance {
          instances = [google_sql_database_instance.main.connection_name]
        }
      }

      containers {
        image   = var.image
        command = ["node"]
        args    = ["dist/migrate.js"]

        resources {
          limits = {
            cpu    = "1"
            memory = "512Mi"
          }
        }

        volume_mounts {
          name       = "cloudsql"
          mount_path = "/cloudsql"
        }

        dynamic "env" {
          for_each = local.db_env
          content {
            name  = env.key
            value = env.value
          }
        }

        env {
          name = "DB_PASSWORD"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.db_password.secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [
      template[0].template[0].containers[0].image,
      client,
      client_version,
    ]
  }

  depends_on = [
    google_secret_manager_secret_version.db_password,
    google_secret_manager_secret_iam_member.api_reads,
    google_project_iam_member.api_cloudsql,
  ]
}
