output "service_url" {
  description = "Public URL of the API (set as EXPO_PUBLIC_API_URL)."
  value       = local.api_url
}

output "cloud_sql_connection_name" {
  description = "project:region:instance, used by the Auth Proxy and the Cloud SQL connector."
  value       = google_sql_database_instance.main.connection_name
}

output "firebase_web_config" {
  description = "Public Firebase web config for the app build."
  value = {
    EXPO_PUBLIC_FIREBASE_API_KEY     = data.google_firebase_web_app_config.web.api_key
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN = data.google_firebase_web_app_config.web.auth_domain
    EXPO_PUBLIC_FIREBASE_PROJECT_ID  = var.project_id
    EXPO_PUBLIC_FIREBASE_APP_ID      = google_firebase_web_app.web.app_id
  }
}

output "hosting_site_id" {
  value = google_firebase_hosting_site.web.site_id
}

output "web_url" {
  value = local.web_origin
}

output "wif_provider" {
  description = "Value for the WIF_PROVIDER repository variable."
  value       = google_iam_workload_identity_pool_provider.github.name
}

output "deployer_service_account" {
  description = "Value for the DEPLOYER_SA repository variable."
  value       = google_service_account.deployer.email
}

output "registry_path" {
  description = "Where images go: <this>/api:<tag>."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.images.repository_id}"
}
