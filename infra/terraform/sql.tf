# Cloud SQL for PostgreSQL 16.
#
# Network choice: the instance has a public IP, but NO authorized networks, so nothing on the
# internet can open a connection to it. Cloud Run reaches it through the built-in Cloud SQL
# connector (a Unix socket at /cloudsql/...), which is IAM-checked and encrypted. This avoids a
# VPC, private service access and a VPC connector (extra moving parts, and a connector costs money).
# Trade-off: the database does have a public address. Private IP is stricter but costs more and
# is harder to learn on. See docs/08-gcp-setup.md.

resource "google_sql_database_instance" "main" {
  name             = "stackopolis-db"
  region           = var.region
  database_version = "POSTGRES_16"

  # Terraform's own guard (it refuses to destroy). The setting inside `settings` is GCP's guard.
  deletion_protection = var.deletion_protection

  settings {
    tier                        = var.db_tier
    edition                     = "ENTERPRISE" # db-f1-micro / db-g1-small only exist in this edition
    availability_type           = "ZONAL"      # one zone; REGIONAL doubles the price for failover
    disk_type                   = "PD_SSD"
    disk_size                   = var.db_disk_size_gb
    disk_autoresize             = true
    deletion_protection_enabled = var.deletion_protection

    backup_configuration {
      enabled                        = true
      start_time                     = "03:00" # UTC
      point_in_time_recovery_enabled = true    # restore to any second in the log retention window
      transaction_log_retention_days = 7

      backup_retention_settings {
        retained_backups = 7
      }
    }

    ip_configuration {
      ipv4_enabled = true
      ssl_mode     = "ENCRYPTED_ONLY"
      # No authorized_networks blocks on purpose.
    }

    maintenance_window {
      day  = 7 # Sunday
      hour = 4
    }
  }

  depends_on = [google_project_service.apis]
}

resource "google_sql_database" "app" {
  name     = "stackopolis"
  instance = google_sql_database_instance.main.name
}

resource "random_password" "db" {
  length  = 32
  special = false # avoids characters that need escaping in connection strings
}

resource "google_sql_user" "api" {
  name     = "stackopolis-api"
  instance = google_sql_database_instance.main.name
  password = random_password.db.result
}
